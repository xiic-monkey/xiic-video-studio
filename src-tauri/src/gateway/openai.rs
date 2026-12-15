use super::{
    api_url, join_path, map_reqwest, prompt_with_negative, read_json, AdapterResult, AppError,
    AssetPayload, CapabilityRequest, ProviderRuntime,
};
use base64::Engine;
use serde_json::{json, Value};

/// gpt-image 系列用 `output_format` / `quality`，不认识 `response_format`。
///
/// 同一套协议还服务 dall-e-3 与火山方舟 seedream，它们仍然要 `response_format`，
/// 所以按模型名分流，而不是整个适配器改口径。
fn is_gpt_image(model: &str) -> bool {
    model.starts_with("gpt-image")
}

/// 质量档位：auto 走服务端默认，不必发出去。
fn quality_of(request: &CapabilityRequest) -> Option<String> {
    let quality = request.params.get("quality").and_then(Value::as_str)?.trim();
    if quality.is_empty() || quality == "auto" {
        return None;
    }
    Some(quality.to_string())
}

/// 复杂度档位：GPT-Image-2.6 起支持，控制渲染前的规划深度。
/// auto 同样不下发，避免旧版 gpt-image 收到不认识的字段直接报错。
fn complexity_of(request: &CapabilityRequest) -> Option<String> {
    let complexity = request.params.get("complexity").and_then(Value::as_str)?.trim();
    if complexity.is_empty() || complexity == "auto" {
        return None;
    }
    Some(complexity.to_string())
}

/// 图片接口的端点：绑定里配了 `defaults.submitPath` 就用它（火山方舟是 /api/v3/...），
/// 否则按 OpenAI 兼容的 /v1 路径拼。
fn image_endpoint(runtime: &ProviderRuntime, model_id: &str, fallback: &str) -> String {
    let configured = runtime
        .profile
        .model(model_id)
        .and_then(|model| model.defaults.get("submitPath"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty());
    match configured {
        Some(path) if path.starts_with('/') => join_path(&runtime.profile.base_url, path),
        Some(path) => api_url(&runtime.profile.base_url, path),
        None => api_url(&runtime.profile.base_url, fallback),
    }
}

/// 随模型变化的图片接口附加字段。
///
/// gpt-image 系列用 `output_format` / `quality`（不认识 `response_format`），
/// dall-e-3 与火山方舟 seedream 仍然要 `response_format`。
fn image_extra_fields(request: &CapabilityRequest) -> Vec<(String, String)> {
    if is_gpt_image(&request.model) {
        let mut fields = vec![("output_format".to_string(), "png".to_string())];
        if let Some(quality) = quality_of(request) {
            fields.push(("quality".to_string(), quality));
        }
        if let Some(complexity) = complexity_of(request) {
            fields.push(("complexity".to_string(), complexity));
        }
        return fields;
    }
    vec![("response_format".to_string(), "b64_json".to_string())]
}

pub async fn chat(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let system = request.params.get("system").and_then(Value::as_str).unwrap_or("").trim();
    let mut messages = Vec::new();
    if !system.is_empty() {
        messages.push(json!({ "role": "system", "content": system }));
    }
    messages.push(json!({ "role": "user", "content": prompt_with_negative(request) }));
    let mut body = json!({
        "model": request.model,
        "messages": messages,
        "stream": false
    });
    // 目录里声明的采样参数：用户在 Inspector 改了就要真的发出去。
    if let Some(temperature) = request.params.get("temperature").and_then(Value::as_f64) {
        body["temperature"] = json!(temperature);
    }
    if let Some(max_tokens) = request.params.get("maxTokens").and_then(Value::as_u64) {
        body["max_tokens"] = json!(max_tokens);
    }
    let response = client
        .post(api_url(&runtime.profile.base_url, "chat/completions"))
        .bearer_auth(&runtime.api_key)
        .header("Idempotency-Key", &request.client_request_id)
        .json(&body)
        .send()
        .await
        .map_err(|error| map_reqwest(error, "OpenAI 兼容文本"))?;
    let value = read_json(response, "OpenAI 兼容文本").await?;
    let content = value
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::new("PROVIDER_BAD_RESPONSE", "文本响应缺少 choices[0].message.content", false).with_raw(value.to_string()))?;
    Ok(AdapterResult {
        status: "succeeded".to_string(),
        outputs: vec![AssetPayload { kind: "text".to_string(), mime: "text/plain".to_string(), url: None, data: Some(content.to_string()) }],
        task_id: None,
        raw: Some(value),
    })
}

pub async fn image_generate(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let count = request.params.get("count").and_then(Value::as_u64).unwrap_or(1).clamp(1, 4);
    let size = request.params.get("size").and_then(Value::as_str).unwrap_or("1024x1536");
    let mut payload = json!({
        "model": request.model,
        "prompt": prompt_with_negative(request),
        "n": count,
        "size": size
    });
    for (key, value) in image_extra_fields(request) {
        payload[key] = json!(value);
    }
    let response = client
        .post(image_endpoint(runtime, &request.model, "images/generations"))
        .bearer_auth(&runtime.api_key)
        .json(&payload)
        .send()
        .await
        .map_err(|error| map_reqwest(error, "OpenAI 兼容图片"))?;
    let value = read_json(response, "OpenAI 兼容图片").await?;
    let outputs = image_outputs(&value)?;
    Ok(AdapterResult { status: "succeeded".to_string(), outputs, task_id: None, raw: Some(value) })
}

pub async fn image_edit(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    // 参考图可以有多张：多张时按 OpenAI 的数组约定发 image[]，
    // 只发第一张会让其余参考图被静默丢弃。
    let images: Vec<&crate::gateway::PreparedInput> = request
        .inputs
        .iter()
        .filter(|input| input.kind == "image" && input.role != "mask")
        .collect();
    if images.is_empty() {
        return Err(AppError::new("CAP_UNSUPPORTED_INPUT", "图片编辑需要至少一张参考图", false));
    }
    let mut parts: Vec<reqwest::multipart::Part> = Vec::new();
    for image in &images {
        let (mime, bytes) = decode_data_input(&image.value)?;
        parts.push(
            reqwest::multipart::Part::bytes(bytes)
                .file_name("image.png")
                .mime_str(&mime)
                .map_err(|error| {
                    AppError::new("PARAM_INVALID", format!("图片 MIME 无效：{error}"), false)
                })?,
        );
    }
    let mut form = reqwest::multipart::Form::new()
        .text("model", request.model.clone())
        .text("prompt", prompt_with_negative(request))
        .text("n", request.params.get("count").and_then(Value::as_u64).unwrap_or(1).to_string())
        .text("size", request.params.get("size").and_then(Value::as_str).unwrap_or("1024x1536").to_string());
    for (key, value) in image_extra_fields(request) {
        form = form.text(key, value);
    }
    if parts.len() == 1 {
        form = form.part("image", parts.remove(0));
    } else {
        for part in parts {
            form = form.part("image[]", part);
        }
    }
    // 局部重绘：蒙版作为独立 multipart 字段发出。
    // 蒙版按 OpenAI 约定是「透明处=重绘」（后端归一化时已把 alpha 反相）。
    if let Some(mask) = request.inputs.iter().find(|input| input.role == "mask" && input.kind == "image") {
        let (mask_mime, mask_bytes) = decode_data_input(&mask.value)?;
        let mask_part = reqwest::multipart::Part::bytes(mask_bytes)
            .file_name("mask.png")
            .mime_str(&mask_mime)
            .map_err(|error| AppError::new("PARAM_INVALID", format!("蒙版 MIME 无效：{error}"), false))?;
        form = form.part("mask", mask_part);
    }
    let response = client
        .post(image_endpoint(runtime, &request.model, "images/edits"))
        .bearer_auth(&runtime.api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|error| map_reqwest(error, "OpenAI 兼容图片编辑"))?;
    let value = read_json(response, "OpenAI 兼容图片编辑").await?;
    let outputs = image_outputs(&value)?;
    Ok(AdapterResult { status: "succeeded".to_string(), outputs, task_id: None, raw: Some(value) })
}

pub async fn speech(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let voice = request.params.get("voice").and_then(Value::as_str).unwrap_or("alloy");
    let format = request.params.get("format").and_then(Value::as_str).unwrap_or("mp3");
    let response = client
        .post(api_url(&runtime.profile.base_url, "audio/speech"))
        .bearer_auth(&runtime.api_key)
        .json(&json!({
            "model": request.model,
            "voice": voice,
            "input": request.prompt,
            "response_format": format
        }))
        .send()
        .await
        .map_err(|error| map_reqwest(error, "OpenAI 兼容语音"))?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|error| map_reqwest(error, "OpenAI 兼容语音"))?;
    if !status.is_success() {
        return Err(super::map_http_status(status, &String::from_utf8_lossy(&bytes), "OpenAI 兼容语音"));
    }
    let mime = match format {
        "wav" => "audio/wav",
        "opus" => "audio/ogg",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        _ => "audio/mpeg",
    };
    Ok(AdapterResult {
        status: "succeeded".to_string(),
        outputs: vec![AssetPayload {
            kind: "audio".to_string(),
            mime: mime.to_string(),
            url: None,
            data: Some(base64::engine::general_purpose::STANDARD.encode(&bytes)),
        }],
        task_id: None,
        raw: None,
    })
}

/// URL 形式的结果按路径扩展名推断图片 MIME，避免固定标成 png 把 jpg/webp 存错扩展名。
fn image_mime_from_url(url: &str) -> &'static str {
    let path = url.split(['?', '#']).next().unwrap_or(url).to_ascii_lowercase();
    if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else if path.ends_with(".gif") {
        "image/gif"
    } else {
        "image/png"
    }
}

/// 按字节魔数识别常见图片格式；只解开头一小段即可判断，解不开时沿用默认 PNG。
fn image_mime_from_b64(b64: &str) -> &'static str {
    let prefix: String = b64.trim().chars().take(24).collect();
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(prefix) else {
        return "image/png";
    };
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        "image/png"
    }
}

fn image_outputs(value: &Value) -> Result<Vec<AssetPayload>, AppError> {
    let data = value.get("data").and_then(Value::as_array)
        .ok_or_else(|| AppError::new("PROVIDER_BAD_RESPONSE", "图片响应缺少 data 数组", false).with_raw(value.to_string()))?;
    let outputs: Vec<AssetPayload> = data.iter().filter_map(|item| {
        if let Some(b64) = item.get("b64_json").and_then(Value::as_str) {
            Some(AssetPayload {
                kind: "image".to_string(),
                mime: image_mime_from_b64(b64).to_string(),
                url: None,
                data: Some(b64.to_string()),
            })
        } else {
            // URL 输出不额外下发请求探测格式，按扩展名推断，认不出来时退回 png。
            item.get("url").and_then(Value::as_str).map(|url| AssetPayload {
                kind: "image".to_string(),
                mime: image_mime_from_url(url).to_string(),
                url: Some(url.to_string()),
                data: None,
            })
        }
    }).collect();
    if outputs.is_empty() {
        return Err(AppError::new("PROVIDER_BAD_RESPONSE", "图片响应没有 url 或 b64_json", false).with_raw(value.to_string()));
    }
    Ok(outputs)
}

fn decode_data_input(value: &str) -> Result<(String, Vec<u8>), AppError> {
    let (mime, bytes) = crate::assets::decode_data_url(value)
        .ok_or_else(|| AppError::new("CAP_UNSUPPORTED_INPUT", "图片编辑 P0 只接受 data URL 参考图", false))?;
    Ok((mime, bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gateway::{CapabilityRequest, ProviderRuntime};
    use serde_json::json;
    use wiremock::matchers::{body_partial_json, body_string_contains, header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn runtime(base_url: &str) -> ProviderRuntime {
        ProviderRuntime {
            profile: crate::gateway::test_profile("openai-compatible", base_url),
            api_key: "test-key".to_string(),
            protocol: "openai-chat".to_string(),
        }
    }

    fn request(capability: &str) -> CapabilityRequest {
        CapabilityRequest {
            capability: capability.to_string(),
            model: "test-model".to_string(),
            prompt: "雨夜街头".to_string(),
            negative: None,
            params: json!({ "system": "你是编剧", "count": 2, "size": "1024x1536", "voice": "alloy", "format": "mp3" }),
            inputs: Vec::new(),
            client_request_id: "req_1".to_string(),
        }
    }

    #[tokio::test]
    async fn chat_returns_text_output() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .and(header("authorization", "Bearer test-key"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "choices": [{ "message": { "content": "第一场：雨夜" } }]
            })))
            .mount(&server)
            .await;
        let result = chat(&reqwest::Client::new(), &runtime(&server.uri()), &request("text.chat"))
            .await
            .expect("chat");
        assert_eq!(result.status, "succeeded");
        assert_eq!(result.outputs[0].kind, "text");
        assert_eq!(result.outputs[0].data.as_deref(), Some("第一场：雨夜"));
    }

    /// 负向约束必须真的进到请求体里，否则用户写的约束等于没写。
    #[tokio::test]
    async fn chat_sends_the_negative_constraint() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .and(body_string_contains("避免出现：字幕、水印"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "choices": [{ "message": { "content": "ok" } }]
            })))
            .mount(&server)
            .await;
        let mut req = request("text.chat");
        req.negative = Some("字幕、水印".to_string());
        let result = chat(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("chat");
        assert_eq!(result.outputs[0].data.as_deref(), Some("ok"));
    }

    #[tokio::test]
    async fn image_generation_decodes_b64_candidates() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/images/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "data": [{ "b64_json": "aGVsbG8=" }, { "url": "https://cdn.example.com/a.png" }]
            })))
            .mount(&server)
            .await;
        let result = image_generate(&reqwest::Client::new(), &runtime(&server.uri()), &request("image.generate"))
            .await
            .expect("image");
        assert_eq!(result.outputs.len(), 2);
        assert_eq!(result.outputs[0].data.as_deref(), Some("aGVsbG8="));
        assert_eq!(result.outputs[1].url.as_deref(), Some("https://cdn.example.com/a.png"));
        assert_eq!(result.outputs[1].mime, "image/png");
    }

    #[test]
    fn url_image_mime_is_inferred_from_extension() {
        assert_eq!(image_mime_from_url("https://cdn.example.com/a.jpg?x=1"), "image/jpeg");
        assert_eq!(image_mime_from_url("https://cdn.example.com/a.WEBP#frag"), "image/webp");
        assert_eq!(image_mime_from_url("https://cdn.example.com/a.gif"), "image/gif");
        assert_eq!(image_mime_from_url("https://cdn.example.com/download?id=1"), "image/png");
    }

    #[tokio::test]
    async fn image_edit_sends_the_mask_as_a_multipart_field() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/images/edits"))
            .and(body_string_contains("name=\"mask\""))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "data": [{ "b64_json": "aGVsbG8=" }]
            })))
            .mount(&server)
            .await;
        let mut edit = request("image.edit");
        edit.inputs = vec![
            crate::gateway::PreparedInput {
                role: "source_image".to_string(), kind: "image".to_string(),
                mime: "image/png".to_string(), value: "data:image/png;base64,aGVsbG8=".to_string(),
            },
            crate::gateway::PreparedInput {
                role: "mask".to_string(), kind: "image".to_string(),
                mime: "image/png".to_string(), value: "data:image/png;base64,bWFzaw==".to_string(),
            },
        ];
        let result = image_edit(&reqwest::Client::new(), &runtime(&server.uri()), &edit)
            .await
            .expect("edit");
        assert_eq!(result.outputs.len(), 1);
    }

    /// gpt-image 系列不认识 response_format：只发 output_format + quality。
    #[test]
    fn gpt_image_uses_output_format_instead_of_response_format() {
        let mut request = request("image.generate");
        request.model = "gpt-image-2.6-flare".to_string();
        request.params["quality"] = json!("high");
        let fields = image_extra_fields(&request);
        assert!(fields.contains(&("output_format".to_string(), "png".to_string())));
        assert!(fields.contains(&("quality".to_string(), "high".to_string())));
        assert!(!fields.iter().any(|(key, _)| key == "response_format"));
    }

    /// auto 档位交给服务端默认，不必发出去。
    #[test]
    fn auto_quality_is_left_to_the_provider() {
        let mut request = request("image.generate");
        request.model = "gpt-image-2.6-flare".to_string();
        request.params["quality"] = json!("auto");
        let fields = image_extra_fields(&request);
        assert!(!fields.iter().any(|(key, _)| key == "quality"));
    }

    /// complexity 是 GPT-Image-2.6 的字段：auto 不发，选了档位才发。
    #[test]
    fn complexity_is_only_sent_when_picked() {
        let mut request = request("image.generate");
        request.model = "gpt-image-2.6-flare".to_string();
        request.params["complexity"] = json!("auto");
        let fields = image_extra_fields(&request);
        assert!(!fields.iter().any(|(key, _)| key == "complexity"));
        request.params["complexity"] = json!("high");
        let fields = image_extra_fields(&request);
        assert!(fields.contains(&("complexity".to_string(), "high".to_string())));
    }

    /// dall-e-3 / seedream 仍走 response_format。
    #[test]
    fn other_image_models_keep_response_format() {
        let mut request = request("image.generate");
        request.model = "dall-e-3".to_string();
        let fields = image_extra_fields(&request);
        assert_eq!(fields, vec![("response_format".to_string(), "b64_json".to_string())]);
    }

    #[tokio::test]
    async fn gpt_image_generation_posts_output_format() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/images/generations"))
            .and(body_string_contains("\"output_format\":\"png\""))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "data": [{ "b64_json": "aGVsbG8=" }]
            })))
            .mount(&server)
            .await;
        let mut req = request("image.generate");
        req.model = "gpt-image-2.6-flare".to_string();
        let result = image_generate(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("image");
        assert_eq!(result.outputs.len(), 1);
    }

    #[test]
    fn b64_image_mime_is_detected_from_magic_bytes() {
        let encode = |bytes: &[u8]| base64::engine::general_purpose::STANDARD.encode(bytes);
        let png = encode(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00]);
        let jpeg = encode(&[0xFF, 0xD8, 0xFF, 0xE0, 0x00]);
        let webp = encode(b"RIFF\x00\x00\x00\x00WEBP");
        assert_eq!(image_mime_from_b64(&png), "image/png");
        assert_eq!(image_mime_from_b64(&jpeg), "image/jpeg");
        assert_eq!(image_mime_from_b64(&webp), "image/webp");
        assert_eq!(image_mime_from_b64("aGVsbG8="), "image/png");

        let outputs = image_outputs(&json!({
            "data": [
                { "b64_json": jpeg },
                { "url": "https://cdn.example.com/a.png" }
            ]
        }))
        .expect("outputs");
        assert_eq!(outputs[0].mime, "image/jpeg");
        assert_eq!(outputs[1].mime, "image/png");
    }

    #[tokio::test]
    async fn unauthorized_maps_to_auth_error() {        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .respond_with(ResponseTemplate::new(401).set_body_string("unauthorized"))
            .mount(&server)
            .await;
        let error = chat(&reqwest::Client::new(), &runtime(&server.uri()), &request("text.chat"))
            .await
            .expect_err("auth");
        assert_eq!(error.code, "AUTH_UNAUTHORIZED");
        assert!(!error.retryable);
    }

    #[tokio::test]
    async fn rate_limit_is_retryable() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .respond_with(ResponseTemplate::new(429).set_body_string("slow down"))
            .mount(&server)
            .await;
        let error = chat(&reqwest::Client::new(), &runtime(&server.uri()), &request("text.chat"))
            .await
            .expect_err("rate");
        assert_eq!(error.code, "RATE_LIMIT");
        assert!(error.retryable);
    }

    #[tokio::test]
    async fn tts_returns_base64_audio() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/audio/speech"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(b"mp3-bytes".to_vec()))
            .mount(&server)
            .await;
        let result = speech(&reqwest::Client::new(), &runtime(&server.uri()), &request("audio.tts"))
            .await
            .expect("tts");
        assert_eq!(result.outputs[0].kind, "audio");
        assert_eq!(result.outputs[0].data.as_deref(), Some("bXAzLWJ5dGVz"));
    }

    /// 目录里声明的采样参数要真的进请求体。
    #[tokio::test]
    async fn chat_sends_temperature_and_max_tokens() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .and(body_partial_json(json!({ "temperature": 0.4, "max_tokens": 2048 })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "choices": [{ "message": { "content": "好" } }]
            })))
            .mount(&server)
            .await;
        let mut req = request("text.chat");
        req.params["temperature"] = json!(0.4);
        req.params["maxTokens"] = json!(2048);
        let result = chat(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("chat");
        assert_eq!(result.status, "succeeded");
    }

    /// 绑定里配了 submitPath 就用它（火山方舟是 /api/v3/...）。
    #[tokio::test]
    async fn image_endpoint_follows_the_configured_submit_path() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/images/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "data": [{ "b64_json": "aGVsbG8=" }]
            })))
            .mount(&server)
            .await;
        let mut run = runtime(&server.uri());
        run.profile.models[0].defaults = json!({ "submitPath": "/api/v3/images/generations" });
        let mut req = request("image.generate");
        req.model = run.profile.models[0].id.clone();
        let result = image_generate(&reqwest::Client::new(), &run, &req)
            .await
            .expect("image");
        assert_eq!(result.outputs.len(), 1);
    }

    /// 多张参考图要都发出去：只发第一张会让其余参考图被静默丢弃。
    #[tokio::test]
    async fn image_edit_sends_every_reference_image() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/images/edits"))
            .and(body_string_contains("name=\"image[]\""))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "data": [{ "b64_json": "aGVsbG8=" }]
            })))
            .mount(&server)
            .await;
        let mut edit = request("image.edit");
        edit.inputs = vec![
            crate::gateway::PreparedInput {
                role: "source_image".to_string(), kind: "image".to_string(),
                mime: "image/png".to_string(), value: "data:image/png;base64,aGVsbG8=".to_string(),
            },
            crate::gateway::PreparedInput {
                role: "reference_image".to_string(), kind: "image".to_string(),
                mime: "image/png".to_string(), value: "data:image/png;base64,dGVzdA==".to_string(),
            },
        ];
        let result = image_edit(&reqwest::Client::new(), &runtime(&server.uri()), &edit)
            .await
            .expect("edit");
        assert_eq!(result.outputs.len(), 1);
    }
}
