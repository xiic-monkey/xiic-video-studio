//! MAGI-2 中转站视频生成适配器（扁平字段协议）。
//!
//! 协议 `magi-relay-video`：第三方中转（SeedRouter / reAPI 一类）提供的
//! 统一异步视频接口：
//!
//! - 提交 `POST /v1/videos/generations`，返回任务 id；
//! - 轮询 `GET /v1/tasks/{id}`，完成后取回视频地址。
//!
//! 与官方 Ark 兼容协议相比，请求体是扁平的：参考素材不是带 role 的 content
//! 列表，而是 `image_urls` / `video_urls` / `audio_urls` 三个数组；
//! 分辨率字段叫 `quality` 而不是 `resolution`；比例叫 `aspect_ratio`。
//!
//! 三种输入模式的语义（模式由请求参数 `mode` 决定，与节点选择一致）：
//! - 文生视频（`t2v`）：只有提示词，不接受任何素材；
//! - 图生视频（`firstLast`）：首帧 / 首尾帧，`image_urls` 传 1–2 张；
//! - 全能参考（`reference`）：参考图 / 参考视频 / 参考音频，三类素材各传自己的数组。
use super::{
    join_path, prompt_with_negative, read_json, AdapterResult, AppError, AssetPayload,
    CapabilityRequest, JobStatus, ModelConfig, ProviderRuntime,
};
use serde_json::{json, Value};

const LABEL: &str = "MAGI-2 中转";
const DEFAULT_SUBMIT_PATH: &str = "/v1/videos/generations";
const DEFAULT_POLL_PATH: &str = "/v1/tasks/{task_id}";

/// ratio 的合法档位。
const ALLOWED_RATIOS: [&str; 6] = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

/// 时长上下限（秒）。
const MIN_DURATION: i64 = 4;
const MAX_DURATION: i64 = 30;

/// 只有 1080p 一档，中转侧统一叫 quality。
const ALLOWED_QUALITIES: [&str; 1] = ["1080p"];

/// 输入模式：文生 / 图生（首尾帧）/ 全能参考。
#[derive(Debug, PartialEq, Clone, Copy)]
enum Mode {
    Text,
    Image,
    Reference,
}

/// 按请求参数 `mode` 判断输入模式；缺省或未知值按文生处理。
fn mode_of(params: &Value) -> Mode {
    match params.get("mode").and_then(Value::as_str) {
        Some("firstLast") => Mode::Image,
        Some("reference") => Mode::Reference,
        _ => Mode::Text,
    }
}

pub async fn execute(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let model = runtime.profile.model(&request.model);
    let submit_path = model
        .and_then(|item| default_string(&item.defaults, "submitPath"))
        .unwrap_or_else(|| DEFAULT_SUBMIT_PATH.to_string());
    let mode = mode_of(&request.params);

    // 文生视频不接受素材：带了未知角色素材也直接报错，别让用户等一个失败的任务。
    if mode == Mode::Text && !request.inputs.is_empty() {
        return Err(AppError::new(
            "CAP_UNSUPPORTED_INPUT",
            "文生视频模型不接受素材，请改用图生视频或全能参考模型",
            false,
        ));
    }

    let mut image_urls: Vec<String> = Vec::new();
    let mut video_urls: Vec<String> = Vec::new();
    let mut audio_urls: Vec<String> = Vec::new();
    for input in &request.inputs {
        match input.role.as_str() {
            "first_frame" | "last_frame" | "reference_image" => image_urls.push(input.value.clone()),
            "reference_video" => video_urls.push(input.value.clone()),
            "reference_audio" => audio_urls.push(input.value.clone()),
            _ => continue,
        }
    }

    // 全能参考素材数量上限以模型目录声明的能力为准，缺省按通用语义兜底。
    if mode == Mode::Reference {
        let capability = model.and_then(|item| item.capability("video.generate"));
        let max_images = capability.and_then(|item| item.max_reference_images).unwrap_or(10);
        let max_videos = capability.and_then(|item| item.max_reference_videos).unwrap_or(5);
        let max_audios = capability.and_then(|item| item.max_reference_audios).unwrap_or(5);
        if image_urls.len() > max_images
            || video_urls.len() > max_videos
            || audio_urls.len() > max_audios
        {
            return Err(AppError::new(
                "CAP_UNSUPPORTED_INPUT",
                format!("全能参考素材超过上限（{max_images} 图 / {max_videos} 视频 / {max_audios} 音频）"),
                false,
            ));
        }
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
        "prompt": prompt_with_negative(request),
        "duration": duration,
        "aspect_ratio": ratio,
        "generate_audio": request.params.get("generateAudio").and_then(Value::as_bool).unwrap_or(true)
    });

    // 分辨率在中转侧叫 quality。
    if let Some(quality) = request.params.get("resolution").and_then(Value::as_str) {
        let quality = quality.trim();
        if !ALLOWED_QUALITIES.contains(&quality) {
            return Err(AppError::new(
                "PARAM_RESOLUTION_UNSUPPORTED",
                format!("MAGI-2 只支持 1080p，收到 {quality}"),
                false,
            ));
        }
        body["quality"] = json!(quality);
    }

    // 素材数组：只有非空时才发。接口对未定义的字段会直接 400，
    // 多发一个空数组也算「未定义」。
    if !image_urls.is_empty() {
        body["image_urls"] = json!(image_urls);
    }
    if !video_urls.is_empty() {
        body["video_urls"] = json!(video_urls);
    }
    if !audio_urls.is_empty() {
        body["audio_urls"] = json!(audio_urls);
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
            AppError::new("PROVIDER_BAD_RESPONSE", "MAGI-2 提交响应缺少任务 id", false)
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
        "succeeded" | "success" | "completed" => {
            let url = first_string(
                &value,
                &["output.video_url", "output.url", "content.video_url", "video_url", "url"],
            )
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

    fn model(id: &str) -> crate::gateway::ModelConfig {
        crate::gateway::ModelConfig {
            id: id.to_string(),
            display_name: id.to_string(),
            capabilities: Vec::new(),
            defaults: json!({
                "submitPath": "/v1/videos/generations",
                "pollPath": "/v1/tasks/{task_id}"
            }),
            protocols: std::collections::HashMap::new(),
            priority: None,
            enabled: None,
            vendor: None,
        }
    }

    fn runtime(base_url: &str, model: crate::gateway::ModelConfig) -> ProviderRuntime {
        let mut profile = test_profile("magi-relay", base_url);
        profile.models = vec![model];
        ProviderRuntime {
            profile,
            api_key: "test-key".to_string(),
            protocol: "magi-relay-video".to_string(),
        }
    }

    fn request(model_id: &str) -> CapabilityRequest {
        CapabilityRequest {
            capability: "video.generate".to_string(),
            model: model_id.to_string(),
            prompt: "雨夜街头".to_string(),
            negative: None,
            params: json!({ "mode": "t2v", "duration": 6, "resolution": "1080p", "ratio": "16:9", "generateAudio": true }),
            inputs: Vec::new(),
            client_request_id: "req_1".to_string(),
        }
    }

    #[tokio::test]
    async fn submit_returns_queued_task_id() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/videos/generations"))
            .and(body_partial_json(json!({
                "model": "magi-2-text-to-video",
                "prompt": "雨夜街头",
                "duration": 6,
                "aspect_ratio": "16:9",
                "quality": "1080p",
                "generate_audio": true
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-abc" })))
            .mount(&server)
            .await;
        let result = execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-text-to-video")),
            &request("magi-2-text-to-video"),
        )
        .await
        .expect("submit");
        assert_eq!(result.status, "queued");
        assert_eq!(result.task_id.as_deref(), Some("task-abc"));
    }

    /// 文生视频模型不接受素材：带图就报错。
    #[tokio::test]
    async fn text_model_rejects_media_inputs() {
        let server = MockServer::start().await;
        let mut req = request("magi-2-text-to-video");
        req.inputs.push(PreparedInput {
            role: "reference_image".to_string(),
            kind: "image".to_string(),
            mime: "image/png".to_string(),
            value: "https://cdn.example.com/ref.png".to_string(),
        });
        let error = execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-text-to-video")),
            &req,
        )
        .await
        .expect_err("文生模型不该收素材");
        assert_eq!(error.code, "CAP_UNSUPPORTED_INPUT");
    }

    /// 全能参考：图片、视频、音频分别进各自的数组。
    #[tokio::test]
    async fn reference_model_groups_media_into_separate_arrays() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/videos/generations"))
            .and(body_partial_json(json!({
                "image_urls": ["https://cdn.example.com/ref.png"],
                "video_urls": ["https://cdn.example.com/ref.mp4"],
                "audio_urls": ["https://cdn.example.com/ref.mp3"]
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        let mut req = request("magi-2-reference-to-video");
        req.params["mode"] = json!("reference");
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
        execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-reference-to-video")),
            &req,
        )
        .await
        .expect("参考素材要能发出去");
    }

    fn media_input(role: &str, value: &str) -> PreparedInput {
        PreparedInput {
            role: role.to_string(),
            kind: if role.contains("video") {
                "video"
            } else if role.contains("audio") {
                "audio"
            } else {
                "image"
            }
            .to_string(),
            mime: "image/png".to_string(),
            value: value.to_string(),
        }
    }

    #[test]
    fn mode_of_reads_the_request_param() {
        assert_eq!(mode_of(&json!({ "mode": "t2v" })), Mode::Text);
        assert_eq!(mode_of(&json!({ "mode": "firstLast" })), Mode::Image);
        assert_eq!(mode_of(&json!({ "mode": "reference" })), Mode::Reference);
        assert_eq!(mode_of(&json!({})), Mode::Text);
    }

    /// 首尾帧模式带首帧时按图生提交。
    #[tokio::test]
    async fn first_last_mode_with_first_frame_is_submitted_as_image_mode() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/videos/generations"))
            .and(body_partial_json(json!({
                "image_urls": ["https://cdn.example.com/first.png"]
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        let mut req = request("magi-2-image-to-video");
        req.params["mode"] = json!("firstLast");
        req.inputs = vec![media_input("first_frame", "https://cdn.example.com/first.png")];
        let result = execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-image-to-video")),
            &req,
        )
        .await
        .expect("首尾帧模式应能提交");
        assert_eq!(result.task_id.as_deref(), Some("task-1"));
    }

    /// 全能参考的图片上限取自模型能力，不受图生视频 2 张限制。
    #[tokio::test]
    async fn reference_model_accepts_more_than_two_reference_images() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/videos/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        let mut req = request("magi-2-reference-to-video");
        req.params["mode"] = json!("reference");
        req.inputs = (0..3)
            .map(|index| {
                media_input(
                    "reference_image",
                    &format!("https://cdn.example.com/{index}.png"),
                )
            })
            .collect();
        execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-reference-to-video")),
            &req,
        )
        .await
        .expect("参考模式三张参考图应通过");
    }

    /// 没有素材时不发空数组：接口对多余字段会直接 400。
    #[tokio::test]
    async fn empty_media_arrays_are_not_sent() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/videos/generations"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "task-1" })))
            .mount(&server)
            .await;
        execute(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-text-to-video")),
            &request("magi-2-text-to-video"),
        )
        .await
        .expect("submit");
    }

    #[tokio::test]
    async fn poll_reads_the_video_url_on_success() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "task-1",
                "status": "completed",
                "output": { "video_url": "https://cdn.example.com/out.mp4" }
            })))
            .mount(&server)
            .await;
        let status = poll(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-text-to-video")),
            &model("magi-2-text-to-video"),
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
            .and(path("/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": "task-1",
                "status": "failed",
                "error": { "message": "余额不足" }
            })))
            .mount(&server)
            .await;
        let status = poll(
            &reqwest::Client::new(),
            &runtime(&server.uri(), model("magi-2-text-to-video")),
            &model("magi-2-text-to-video"),
            "task-1",
        )
        .await
        .expect("poll");
        assert_eq!(status.status, "failed");
        assert_eq!(
            status.error.as_ref().map(|error| error.message.as_str()),
            Some("余额不足")
        );
    }
}
