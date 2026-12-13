//! Sand.ai MAGI-2 视频生成适配器（方舟 Ark 兼容协议）。
//!
//! 协议 `magi-video`：异步协议，提交返回任务 id，再轮询任务状态取回视频地址。
//!
//! 请求体与火山方舟的 Seedance 兼容：content 是带 role 的内容列表
//! （`first_frame` / `last_frame` / `reference_image` / `reference_video` /
//! `reference_audio`），外加 duration、ratio、resolution、generate_audio。
//!
//! 但和 Seedance 有三处实质差异，不能直接复用那个适配器：
//! 1. ratio 只接受固定的几档，**没有 adaptive**。首尾帧任务也要如实发用户选的档。
//! 2. 首尾帧与通用参考素材**互斥**：接口不接受「首帧 + 参考图」这种混合请求。
//! 3. resolution 只支持 1080p，且 generate_audio 默认开启。
//!
//! 提交端点返回 200 与 id（不是火山方舟那种 202），轮询地址在同一个
//! `/contents/generations/tasks/{id}` 下。
use super::{
    join_path, prompt_with_negative, read_json, AdapterResult, AppError, AssetPayload,
    CapabilityRequest, JobStatus, ModelConfig, ProviderRuntime,
};
use serde_json::{json, Value};

const LABEL: &str = "Sand.ai 视频";
const DEFAULT_SUBMIT_PATH: &str = "/compatible/ark/api/v3/contents/generations/tasks";
const DEFAULT_POLL_PATH: &str = "/compatible/ark/api/v3/contents/generations/tasks/{task_id}";

/// ratio 的合法档位。接口不接受 adaptive，比例不合法直接报错而不是静默降级。
const ALLOWED_RATIOS: [&str; 6] = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

/// 时长上下限（秒）。接口接受 4–30 的整数。
const MIN_DURATION: i64 = 4;
const MAX_DURATION: i64 = 30;

/// 只支持的分辨率。
const ALLOWED_RESOLUTIONS: [&str; 1] = ["1080p"];

pub async fn execute(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let model = runtime.profile.model(&request.model);
    let submit_path = model
        .and_then(|item| default_string(&item.defaults, "submitPath"))
        .unwrap_or_else(|| DEFAULT_SUBMIT_PATH.to_string());

    // content 第一项是文本提示词，其后按输入顺序追加图片/视频/音频。
    let mut content = vec![json!({ "type": "text", "text": prompt_with_negative(request) })];
    let mut has_frame = false;
    let mut has_reference = false;
    for input in &request.inputs {
        match input.role.as_str() {
            "first_frame" => {
                content.push(json!({
                    "type": "image_url",
                    "role": "first_frame",
                    "image_url": { "url": input.value }
                }));
                has_frame = true;
            }
            "last_frame" => {
                content.push(json!({
                    "type": "image_url",
                    "role": "last_frame",
                    "image_url": { "url": input.value }
                }));
                has_frame = true;
            }
            "reference_image" => {
                content.push(json!({
                    "type": "image_url",
                    "role": "reference_image",
                    "image_url": { "url": input.value }
                }));
                has_reference = true;
            }
            "reference_video" => {
                content.push(json!({
                    "type": "video_url",
                    "role": "reference_video",
                    "video_url": { "url": input.value }
                }));
                has_reference = true;
            }
            "reference_audio" => {
                content.push(json!({
                    "type": "audio_url",
                    "role": "reference_audio",
                    "audio_url": { "url": input.value }
                }));
                has_reference = true;
            }
            _ => continue,
        }
    }

    // 首尾帧与通用参考不能混用：接口会直接拒掉这种请求，
    // 在提交前拦下来并说清原因，比让用户等一个失败的任务好。
    if has_frame && has_reference {
        return Err(AppError::new(
            "PARAM_MODE_CONFLICT",
            "MAGI-2 的首尾帧与全能参考不能同时使用，请二选一",
            false,
        ));
    }

    let ratio = request
        .params
        .get("ratio")
        .and_then(Value::as_str)
        .unwrap_or("16:9")
        .trim()
        .to_string();
    if !ALLOWED_RATIOS.contains(&ratio.as_str()) {
        return Err(AppError::new(
            "PARAM_RATIO_UNSUPPORTED",
            format!("MAGI-2 不支持 {ratio} 比例，可选：{}", ALLOWED_RATIOS.join("、")),
            false,
        ));
    }

    let duration = request.params.get("duration").and_then(Value::as_i64).unwrap_or(5);
    if !(MIN_DURATION..=MAX_DURATION).contains(&duration) {
        return Err(AppError::new(
            "PARAM_DURATION_RANGE",
            format!("MAGI-2 时长需在 {MIN_DURATION}–{MAX_DURATION} 秒之间"),
            false,
        ));
    }

    let mut body = json!({
        "model": request.model,
        "content": content,
        "duration": duration,
        "ratio": ratio,
        // generate_audio 默认开启：MAGI-2 的音画是同一次生成出来的，
        // 不显式下发会拿到带声的视频，与界面上的开关状态对不上。
        "generate_audio": request.params.get("generateAudio").and_then(Value::as_bool).unwrap_or(true)
    });

    // 分辨率：目录里选的值要真的发出去，否则 1080p 会被悄悄降级。
    // 只有 1080p 一档，别的档位直接报错。
    if let Some(resolution) = request.params.get("resolution").and_then(Value::as_str) {
        let resolution = resolution.trim();
        if !ALLOWED_RESOLUTIONS.contains(&resolution) {
            return Err(AppError::new(
                "PARAM_RESOLUTION_UNSUPPORTED",
                format!("MAGI-2 只支持 1080p，收到 {resolution}"),
                false,
            ));
        }
        body["resolution"] = json!(resolution);
    }

    let response = client
        .post(join_path(&runtime.profile.base_url, &submit_path))
        .bearer_auth(&runtime.api_key)
        .json(&body)
        .send()
        .await
        .map_err(|error| super::map_reqwest(error, LABEL))?;
    let value = read_json(response, LABEL).await?;
    let task_id = first_string(&value, &["id", "task_id", "taskId"])
        .ok_or_else(|| {
            AppError::new("PROVIDER_BAD_RESPONSE", "Sand.ai 提交响应缺少任务 id", false)
                .with_raw(value.to_string())
        })?;
    Ok(AdapterResult {
        status: "queued".to_string(),
        outputs: Vec::new(),
        task_id: Some(task_id),
        raw: Some(value),
    })
}

pub async fn poll(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    model: &ModelConfig,
    task_id: &str,
) -> Result<JobStatus, AppError> {
    let poll_path = default_string(&model.defaults, "pollPath")
        .unwrap_or_else(|| DEFAULT_POLL_PATH.to_string());
    let url = join_path(
        &runtime.profile.base_url,
        &poll_path.replace("{task_id}", task_id),
    );
    let response = client
        .get(url)
        .bearer_auth(&runtime.api_key)
        .send()
        .await
        .map_err(|error| super::map_reqwest(error, LABEL))?;
    let value = read_json(response, LABEL).await?;

    let raw_status = first_string(&value, &["status", "task_status"]).unwrap_or_default();
    let normalized = raw_status.to_ascii_lowercase();
    match normalized.as_str() {
        "succeeded" | "success" => {
            let url = first_string(&value, &["content.video_url", "content.url", "video_url", "url"])
                .ok_or_else(|| {
                    AppError::new("TASK_RESULT_UNRECOGNIZED", "任务成功但未找到视频 URL", false)
                        .with_raw(value.to_string())
                })?;
            Ok(JobStatus {
                status: "succeeded".to_string(),
                progress: Some(100.0),
                outputs: vec![AssetPayload {
                    kind: "video".to_string(),
                    mime: "video/mp4".to_string(),
                    url: Some(url),
                    data: None,
                }],
                raw_status: Some(raw_status),
                error: None,
            })
        }
        "failed" | "fail" | "error" => {
            let message = first_string(&value, &["error.message", "message", "error"])
                .unwrap_or_else(|| "视频任务失败".to_string());
            Ok(JobStatus {
                status: "failed".to_string(),
                progress: None,
                outputs: Vec::new(),
                raw_status: Some(raw_status),
                error: Some(AppError::new("TASK_FAILED", message, false).with_raw(value.to_string())),
            })
        }
        "cancelled" | "canceled" => Ok(JobStatus {
            status: "cancelled".to_string(),
            progress: None,
            outputs: Vec::new(),
            raw_status: Some(raw_status),
            error: None,
        }),
        "expired" | "timeout" => Ok(JobStatus {
            status: "failed".to_string(),
            progress: None,
            outputs: Vec::new(),
            raw_status: Some(raw_status),
            error: Some(
                AppError::new("TASK_FAILED", "视频任务已超时过期", false)
                    .with_raw(value.to_string()),
            ),
        }),
        _ => Ok(JobStatus {
            status: "polling".to_string(),
            progress: None,
            outputs: Vec::new(),
            raw_status: Some(raw_status),
            error: None,
        }),
    }
}

pub async fn cancel(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    model: &ModelConfig,
    task_id: &str,
) -> Result<(), AppError> {
    let poll_path = default_string(&model.defaults, "pollPath")
        .unwrap_or_else(|| DEFAULT_POLL_PATH.to_string());
    let url = join_path(
        &runtime.profile.base_url,
        &poll_path.replace("{task_id}", task_id),
    );
    let response = client
        .delete(url)
        .bearer_auth(&runtime.api_key)
        .send()
        .await
        .map_err(|error| super::map_reqwest(error, LABEL))?;
    let status = response.status();
    if status.is_success() || status.as_u16() == 404 {
        return Ok(());
    }
    Err(super::map_http_status(
        status,
        &response.text().await.unwrap_or_default(),
        LABEL,
    ))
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

fn first_string(value: &Value, paths: &[&str]) -> Option<String> {
    for path in paths {
        let mut current = value;
        let mut found = true;
        for segment in path.split('.') {
            match current.get(segment) {
                Some(next) => current = next,
                None => {
                    found = false;
                    break;
                }
            }
        }
        if found {
            if let Some(text) = current.as_str() {
                if !text.is_empty() {
                    return Some(text.to_string());
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gateway::{test_profile, PreparedInput, ProviderRuntime};
    use serde_json::json;
    use wiremock::matchers::{body_partial_json, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn model() -> crate::gateway::ModelConfig {
        crate::gateway::ModelConfig {
            id: "magi-2".to_string(),
            display_name: "MAGI-2".to_string(),
            capabilities: Vec::new(),
            defaults: json!({
                "submitPath": "/compatible/ark/api/v3/contents/generations/tasks",
                "pollPath": "/compatible/ark/api/v3/contents/generations/tasks/{task_id}"
            }),
            protocols: std::collections::HashMap::new(),
            priority: None,
            enabled: None,
            vendor: None,
        }
    }

    fn runtime(base_url: &str) -> ProviderRuntime {
        let mut profile = test_profile("sand-video", base_url);
        profile.models = vec![model()];
        ProviderRuntime {
            profile,
            api_key: "test-key".to_string(),
            protocol: "magi-video".to_string(),
        }
    }

    fn request() -> CapabilityRequest {
        CapabilityRequest {
            capability: "video.generate".to_string(),
            model: "magi-2".to_string(),
            prompt: "雨夜街头".to_string(),
            negative: None,
            params: json!({ "duration": 6, "resolution": "1080p", "ratio": "16:9", "generateAudio": true }),
            inputs: vec![PreparedInput {
                role: "first_frame".to_string(),
                kind: "image".to_string(),
                mime: "image/png".to_string(),
                value: "https://cdn.example.com/frame.png".to_string(),
            }],
            client_request_id: "req_1".to_string(),
        }
    }

    #[tokio::test]
    async fn submit_returns_queued_task_id() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/compatible/ark/api/v3/contents/generations/tasks"))
            .and(body_partial_json(json!({
                "model": "magi-2",
                "content": [
                    { "type": "text", "text": "雨夜街头" },
                    { "type": "image_url", "role": "first_frame", "image_url": { "url": "https://cdn.example.com/frame.png" } }
                ],
                "duration": 6,
                "ratio": "16:9",
                "resolution": "1080p",
                "generate_audio": true
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "987654321" })))
            .mount(&server)
            .await;
        let result = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect("submit");
        assert_eq!(result.status, "queued");
        assert_eq!(result.task_id.as_deref(), Some("987654321"));
        assert!(result.outputs.is_empty());
    }

    /// 首尾帧任务的比例要如实发用户选的那档：MAGI-2 没有 adaptive 这一档，
    /// 照抄 Seedance 的做法发 adaptive 会被接口拒掉。
    #[tokio::test]
    async fn first_frame_keeps_the_chosen_ratio() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/compatible/ark/api/v3/contents/generations/tasks"))
            .and(body_partial_json(json!({ "ratio": "9:16" })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        let mut req = request();
        req.params["ratio"] = json!("9:16");
        execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("首尾帧任务");
    }

    /// 首尾帧与通用参考素材互斥：混着发会被接口拒，
    /// 提交前拦下来并给出说清原因的错误。
    #[tokio::test]
    async fn mixed_frame_and_reference_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.inputs.push(PreparedInput {
            role: "reference_image".to_string(),
            kind: "image".to_string(),
            mime: "image/png".to_string(),
            value: "https://cdn.example.com/ref.png".to_string(),
        });
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("混合模式要报错");
        assert_eq!(error.code, "PARAM_MODE_CONFLICT");
    }

    /// adaptive 不是合法档位：直接报错，不静默改成别的比例。
    #[tokio::test]
    async fn adaptive_ratio_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.params["ratio"] = json!("adaptive");
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("adaptive 要报错");
        assert_eq!(error.code, "PARAM_RATIO_UNSUPPORTED");
    }

    /// 只有 1080p 一档：别的分辨率要报错，别把 720p 发过去。
    #[tokio::test]
    async fn non_1080p_resolution_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.params["resolution"] = json!("720p");
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("720p 要报错");
        assert_eq!(error.code, "PARAM_RESOLUTION_UNSUPPORTED");
    }

    /// 时长越界要拦：接口只接受 4–30 秒。
    #[tokio::test]
    async fn out_of_range_duration_is_rejected() {
        let server = MockServer::start().await;
        let mut req = request();
        req.params["duration"] = json!(60);
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect_err("越界时长要报错");
        assert_eq!(error.code, "PARAM_DURATION_RANGE");
    }

    /// 参考素材按 role 标记发出去，接口才知道是图、视频还是音频。
    #[tokio::test]
    async fn reference_media_use_role_tagged_content() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/compatible/ark/api/v3/contents/generations/tasks"))
            .and(body_partial_json(json!({
                "content": [
                    { "type": "text", "text": "雨夜街头" },
                    { "type": "image_url", "role": "reference_image", "image_url": { "url": "https://cdn.example.com/ref.png" } },
                    { "type": "video_url", "role": "reference_video", "video_url": { "url": "https://cdn.example.com/ref.mp4" } },
                    { "type": "audio_url", "role": "reference_audio", "audio_url": { "url": "https://cdn.example.com/ref.mp3" } }
                ]
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        let mut req = request();
        req.inputs = vec![
            PreparedInput {
                role: "reference_image".to_string(),
                kind: "image".to_string(),
                mime: "image/png".to_string(),
                value: "https://cdn.example.com/ref.png".to_string(),
            },
            PreparedInput {
                role: "reference_video".to_string(),
                kind: "video".to_string(),
                mime: "video/mp4".to_string(),
                value: "https://cdn.example.com/ref.mp4".to_string(),
            },
            PreparedInput {
                role: "reference_audio".to_string(),
                kind: "audio".to_string(),
                mime: "audio/mpeg".to_string(),
                value: "https://cdn.example.com/ref.mp3".to_string(),
            },
        ];
        execute(&reqwest::Client::new(), &runtime(&server.uri()), &req)
            .await
            .expect("参考素材要能发出去");
    }

    #[tokio::test]
    async fn poll_reads_the_video_url_on_success() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/compatible/ark/api/v3/contents/generations/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "task-1",
                "status": "succeeded",
                "content": { "video_url": "https://cdn.example.com/out.mp4" }
            })))
            .mount(&server)
            .await;
        let status = poll(
            &reqwest::Client::new(),
            &runtime(&server.uri()),
            &model(),
            "task-1",
        )
        .await
        .expect("poll");
        assert_eq!(status.status, "succeeded");
        assert_eq!(
            status.outputs.first().and_then(|item| item.url.as_deref()),
            Some("https://cdn.example.com/out.mp4")
        );
    }

    #[tokio::test]
    async fn poll_surfaces_the_failure_message() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/compatible/ark/api/v3/contents/generations/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "task-1",
                "status": "failed",
                "error": { "message": "内容审核未通过" }
            })))
            .mount(&server)
            .await;
        let status = poll(
            &reqwest::Client::new(),
            &runtime(&server.uri()),
            &model(),
            "task-1",
        )
        .await
        .expect("poll");
        assert_eq!(status.status, "failed");
        assert_eq!(
            status.error.as_ref().map(|error| error.code.as_str()),
            Some("TASK_FAILED")
        );
    }
}
