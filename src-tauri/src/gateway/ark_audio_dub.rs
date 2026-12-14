//! 火山方舟 Seed Audio 1.5 视频翻配适配器。
//!
//! 协议 `ark-audio-dub`：同步接口，POST 一次直接返回翻好的成品视频。
//!
//! 与 Seedance 的异步协议完全不同，这里没有任务 id、没有轮询端点：
//! 端点是 `/api/v3/contents/generations`，四类音频任务靠 `content` 里的
//! `role` 区分，视频翻配固定用 `role = "dubbing_video"`。
//!
//! 官方明确说明「视频翻配任务生成时长为 10 分钟级」，所以请求超时必须
//! 单独放宽：全局 client 的 600 秒会在这类任务上先超时。
use super::{
    join_path, read_json, AdapterResult, AppError, AssetPayload, CapabilityRequest, ProviderRuntime,
};
use serde_json::{json, Value};
use std::time::Duration;

const LABEL: &str = "Seed Audio 视频翻配";
const DEFAULT_SUBMIT_PATH: &str = "/api/v3/contents/generations";

/// 翻配是 10 分钟级的长任务：比全局超时宽出一倍，给上游留足余量。
const REQUEST_TIMEOUT: Duration = Duration::from_secs(1800);

pub async fn execute(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let model = runtime.profile.model(&request.model);
    let submit_path = model
        .and_then(|item| default_string(&item.defaults, "submitPath"))
        .unwrap_or_else(|| DEFAULT_SUBMIT_PATH.to_string());

    // 待翻配的视频：上游只接受公网地址（或 TOS URI），本地素材要先传上素材桶。
    let source = request
        .inputs
        .iter()
        .find(|input| input.role == "reference_video")
        .ok_or_else(|| {
            AppError::new("PARAM_INPUT_MISSING", "视频翻配需要一条待翻配的视频", false)
        })?;
    let video_url = source.value.trim().to_string();
    if video_url.is_empty() {
        return Err(AppError::new(
            "PARAM_INPUT_MISSING",
            "视频翻配需要一条待翻配的视频",
            false,
        ));
    }

    // 目标语言是必填项：不给就等于让上游自己挑一种语言。
    let target_language = param_string(&request.params, "targetLanguage").ok_or_else(|| {
        AppError::new("PARAM_INVALID", "视频翻配需要指定目标语言", false)
    })?;

    let mut dubbing_config = json!({ "target_language": target_language });
    // 人声增强档位：选了就必须发出去，否则用户选了「重度」也只会拿到默认档。
    if let Some(enhancement) = param_string(&request.params, "dialogueEnhancement") {
        dubbing_config["dialogue_enhancement"] = json!(enhancement);
    }

    let body = json!({
        "model": request.model,
        "content": [{
            "type": "video_url",
            "video_url": { "url": video_url },
            "role": "dubbing_video"
        }],
        "dubbing_config": dubbing_config,
        // 只要成品视频：音轨与字幕不在本节点的产物范围里。
        "include": ["video_url"],
    });

    let response = client
        .post(join_path(&runtime.profile.base_url, &submit_path))
        .bearer_auth(&runtime.api_key)
        .json(&body)
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .map_err(|error| super::map_reqwest(error, LABEL))?;
    let value = read_json(response, LABEL).await?;

    // 方舟兼容接口常见「HTTP 200 但 body 里带 error」：不看这一层，
    // 一个失败请求会被当成成功，然后因为没有 content.video_url 而报成
    // 「响应缺字段」，把真正的原因盖掉。
    //
    // 归类成「响应结构不认识」而不是「参数无效」：这类响应无法判断是参数问题
    // 还是限流，归成参数错会直接掐掉换 Key 的机会（should_fallback 不放行
    // PARAM_INVALID）；归成 PROVIDER_BAD_RESPONSE 则会按顺序换一家 / 换 Key
    // 再试一次，最后仍失败时用户看到的还是上游原话。
    if let Some(error) = value.get("error").filter(|error| !error.is_null()) {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .or_else(|| error.as_str())
            .filter(|text| !text.is_empty())
            .unwrap_or("视频翻配请求失败")
            .to_string();
        return Err(
            AppError::new("PROVIDER_BAD_RESPONSE", message, false).with_raw(value.to_string())
        );
    }

    // 翻好的视频地址在 content.video_url。
    let output_url = value
        .pointer("/content/video_url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .ok_or_else(|| {
            AppError::new("PROVIDER_BAD_RESPONSE", "视频翻配响应缺少 content.video_url", false)
                .with_raw(value.to_string())
        })?
        .to_string();

    // 成品视频的格式与输入一致：输入是 mov 就别按 mp4 存。
    let mime = if source.mime.starts_with("video/") {
        source.mime.clone()
    } else {
        "video/mp4".to_string()
    };

    Ok(AdapterResult {
        status: "succeeded".to_string(),
        outputs: vec![AssetPayload {
            kind: "video".to_string(),
            mime,
            url: Some(output_url),
            data: None,
        }],
        task_id: None,
        raw: Some(value),
    })
}

/// 从模型 defaults 里读协议自定义路径。
fn default_string(defaults: &Value, key: &str) -> Option<String> {
    defaults
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(|text| text.to_string())
}

/// 从请求参数里读一个非空字符串。
fn param_string(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(|text| text.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gateway::{test_profile, CapabilityRequest, PreparedInput, ProviderRuntime};
    use serde_json::json;
    use wiremock::matchers::{body_partial_json, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn runtime(base_url: &str) -> ProviderRuntime {
        let mut profile = test_profile("openai-compatible", base_url);
        profile.models = vec![crate::gateway::ModelConfig {
            id: "doubao-seed-audio-1-5-261128".to_string(),
            display_name: "Seed Audio 1.5".to_string(),
            capabilities: Vec::new(),
            defaults: json!({ "submitPath": "/api/v3/contents/generations" }),
            protocols: std::collections::HashMap::new(),
            priority: None,
            enabled: None,
            vendor: None,
        }];
        ProviderRuntime {
            profile,
            api_key: "test-key".to_string(),
            protocol: "ark-audio-dub".to_string(),
        }
    }

    fn request() -> CapabilityRequest {
        CapabilityRequest {
            capability: "video.dub".to_string(),
            model: "doubao-seed-audio-1-5-261128".to_string(),
            prompt: String::new(),
            negative: None,
            params: json!({ "targetLanguage": "fr", "dialogueEnhancement": "medium" }),
            inputs: vec![PreparedInput {
                role: "reference_video".to_string(),
                kind: "video".to_string(),
                mime: "video/mp4".to_string(),
                value: "https://cdn.example.com/source.mp4".to_string(),
            }],
            client_request_id: "req_1".to_string(),
        }
    }

    /// 翻配任务靠 role 区分：必须是 dubbing_video，且带上目标语言。
    #[tokio::test]
    async fn submit_sends_dubbing_role_and_target_language() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/contents/generations"))
            .and(body_partial_json(json!({
                "model": "doubao-seed-audio-1-5-261128",
                "content": [{
                    "type": "video_url",
                    "video_url": { "url": "https://cdn.example.com/source.mp4" },
                    "role": "dubbing_video"
                }],
                "dubbing_config": { "target_language": "fr", "dialogue_enhancement": "medium" },
                "include": ["video_url"]
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "cg-2026-xxxx",
                "content": {
                    "video_url": "https://cdn.example.com/dubbed.mp4",
                    "audios": [{ "url": "https://cdn.example.com/dubbed.wav" }]
                },
                "dubbing_config": { "target_language": "fr" },
                "usage": { "duration_ms": 18080, "final_duration_ms": 18080 }
            })))
            .mount(&server)
            .await;
        let result = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect("翻配提交");
        assert_eq!(result.status, "succeeded");
        assert!(result.task_id.is_none());
        // 成品视频必须是第一个产物：运行记录按首个产物解析节点输出。
        assert_eq!(result.outputs.len(), 1);
        assert_eq!(result.outputs[0].kind, "video");
        assert_eq!(result.outputs[0].mime, "video/mp4");
        assert_eq!(
            result.outputs[0].url.as_deref(),
            Some("https://cdn.example.com/dubbed.mp4")
        );
    }

    /// 没有待翻配视频：提交前就要拦下，不能白跑一次远端请求。
    #[tokio::test]
    async fn submit_without_reference_video_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.inputs.clear();
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("没有视频不能提交");
        assert_eq!(error.code, "PARAM_INPUT_MISSING");
    }

    /// 缺目标语言：上游会自己挑语言，必须在本地拦住。
    #[tokio::test]
    async fn submit_without_target_language_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.params = json!({});
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("缺目标语言不能提交");
        assert_eq!(error.code, "PARAM_INVALID");
    }

    /// 响应里没有成品视频地址：不能当成成功。
    #[tokio::test]
    async fn response_without_video_url_is_rejected() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/contents/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "cg-2026-xxxx",
                "content": { "audios": [{ "url": "https://cdn.example.com/dubbed.wav" }] }
            })))
            .mount(&server)
            .await;
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect_err("没有成品视频不能算成功");
        assert_eq!(error.code, "PROVIDER_BAD_RESPONSE");
    }

    /// 成品视频格式与输入一致：输入是 mov 就不能按 mp4 存。
    #[tokio::test]
    async fn output_mime_follows_input_video() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/contents/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "content": { "video_url": "https://cdn.example.com/dubbed.mov" }
            })))
            .mount(&server)
            .await;
        let mut req = request();
        req.inputs[0].mime = "video/quicktime".to_string();
        let result = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("翻配提交");
        assert_eq!(result.outputs[0].mime, "video/quicktime");
    }

    /// 方舟兼容接口常见「HTTP 200 但 body 里带 error」：
    /// 不看这一层就会把失败请求当成成功。
    #[tokio::test]
    async fn error_inside_successful_status_is_reported() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/contents/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "error": { "code": "InvalidParameter", "message": "视频时长超出范围" }
            })))
            .mount(&server)
            .await;
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect_err("失败响应不能当成功");
        assert_eq!(error.code, "PROVIDER_BAD_RESPONSE");
        assert_eq!(error.message, "视频时长超出范围");
        // 这类响应无法分类，不能掐掉换 Key 的机会。
        assert!(super::super::should_fallback(&error));
    }

    /// `"error": null` 是正常响应字段，不能被误判成失败。
    #[tokio::test]
    async fn null_error_field_is_not_a_failure() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v3/contents/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "cg-2026-xxxx",
                "error": null,
                "content": { "video_url": "https://cdn.example.com/dubbed.mp4" }
            })))
            .mount(&server)
            .await;
        let result = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect("error 为 null 应当按成功处理");
        assert_eq!(result.status, "succeeded");
        assert_eq!(
            result.outputs[0].url.as_deref(),
            Some("https://cdn.example.com/dubbed.mp4")
        );
    }
}
