//! 火山引擎 AI MediaKit 视频画质增强（超分）适配器。
//!
//! 协议 `volc-enhance-video`：异步协议，提交返回任务 id，再轮询任务状态取回增强后的视频地址。
//!
//! MediaKit 的提交端点按工具版本分开：标准版 / 专业版用
//! `/api/v1/tools/enhance-video`，极速版用 `/api/v1/tools/enhance-video-fast`。
//! 所以提交路径、工具版本、场景都从模型 defaults 读——不同模型条目代表不同工具，
//! 不从请求参数里取，避免用户参数和实际工具版本对不上。
use super::{
    join_path, read_json, AdapterResult, AppError, AssetPayload, CapabilityRequest, JobStatus,
    ModelConfig, ProviderRuntime,
};
use serde_json::{json, Value};

const LABEL: &str = "火山画质增强";
const DEFAULT_SUBMIT_PATH: &str = "/api/v1/tools/enhance-video";
const DEFAULT_POLL_PATH: &str = "/api/v1/tasks/{task_id}";

pub async fn execute(
    client: &reqwest::Client,
    runtime: &ProviderRuntime,
    request: &CapabilityRequest,
) -> Result<AdapterResult, AppError> {
    let model = runtime.profile.model(&request.model);
    let submit_path = model
        .and_then(|item| default_string(&item.defaults, "submitPath"))
        .unwrap_or_else(|| DEFAULT_SUBMIT_PATH.to_string());
    // 工具版本与场景属于「用哪个工具」的决定，跟着模型条目走，不跟用户参数走。
    let tool_version = model.and_then(|item| default_string(&item.defaults, "toolVersion"));
    let scene = model.and_then(|item| default_string(&item.defaults, "scene"));

    // 待增强的视频：上游只接受 URL，本地文件要先传上去，所以这里只认 URL 形态的输入。
    let video_url = request
        .inputs
        .iter()
        .find(|input| input.role == "reference_video")
        .map(|input| input.value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            AppError::new("PARAM_INPUT_MISSING", "画质增强需要一条待增强的视频", false)
        })?;

    let mut body = json!({ "video_url": video_url });
    // 分辨率：目录里选的值要真的发出去，否则用户选的 1080p 会被悄悄降级。
    if let Some(resolution) = param_string(&request.params, "resolution") {
        body["resolution"] = json!(resolution);
    }
    // 帧率保持整数形态：上游对 60.0 和 60 的接受度不一致，按整数下发更稳。
    if let Some(fps) = request.params.get("fps").and_then(|value| {
        value
            .as_i64()
            .map(|number| json!(number))
            .or_else(|| value.as_f64().map(|number| json!(number)))
    }) {
        body["fps"] = fps;
    }
    if let Some(bitrate) = param_string(&request.params, "bitrateLevel") {
        body["bitrate_level"] = json!(bitrate);
    }
    if let Some(version) = tool_version.clone() {
        body["tool_version"] = json!(version);
    }
    // scene 只有标准版认：极速版和专业版传 scene 会被上游判成参数错误。
    if tool_version.as_deref() == Some("standard") {
        if let Some(scene) = scene {
            body["scene"] = json!(scene);
        }
    }

    let response = client
        .post(join_path(&runtime.profile.base_url, &submit_path))
        .bearer_auth(&runtime.api_key)
        .json(&body)
        .send()
        .await
        .map_err(|error| super::map_reqwest(error, LABEL))?;
    let value = read_json(response, LABEL).await?;
    // MediaKit 提交失败也是 HTTP 200，失败信息放在 body 的 success/error 里，
    // 不看 success 字段就会把一个失败任务当成成功任务去轮询。
    if value.get("success").and_then(Value::as_bool) == Some(false) {
        let message = first_string(&value, &["error.message", "message"])
            .unwrap_or_else(|| "画质增强任务提交失败".to_string());
        return Err(AppError::new("PARAM_INVALID", message, false).with_raw(value.to_string()));
    }
    let task_id = first_string(&value, &["task_id", "taskId", "id"])
        .ok_or_else(|| {
            AppError::new("PROVIDER_BAD_RESPONSE", "火山画质增强提交响应缺少任务 id", false)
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
    // MediaKit 查询失败也可能是 HTTP 200 且 success=false；不看这一层会一直轮询到超时。
    if value.get("success").and_then(Value::as_bool) == Some(false) {
        let message = first_string(&value, &["error.message", "message", "error"])
            .unwrap_or_else(|| "画质增强任务失败".to_string());
        return Ok(JobStatus {
            status: "failed".to_string(),
            progress: None,
            outputs: Vec::new(),
            raw_status: Some(if raw_status.is_empty() {
                "failed".to_string()
            } else {
                raw_status
            }),
            error: Some(
                AppError::new("TASK_FAILED", message, false).with_raw(value.to_string()),
            ),
        });
    }
    let normalized = raw_status.to_ascii_lowercase();
    match normalized.as_str() {
        "completed" | "succeeded" | "success" => {
            // 结果地址可能放在 result 里，也可能平铺在顶层，两处都试。
            let url = first_string(
                &value,
                &["result.video_url", "video_url", "output.video_url", "url"],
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
                .unwrap_or_else(|| "画质增强任务失败".to_string());
            Ok(JobStatus {
                status: "failed".to_string(),
                progress: None,
                outputs: Vec::new(),
                raw_status: Some(raw_status),
                error: Some(AppError::new("TASK_FAILED", message, false).with_raw(value.to_string())),
            })
        }
        // 过期是终态：当成轮询中会让节点永远挂着。
        "expired" | "timeout" => Ok(JobStatus {
            status: "failed".to_string(),
            progress: None,
            outputs: Vec::new(),
            raw_status: Some(raw_status),
            error: Some(
                AppError::new("TASK_FAILED", "任务已超时过期", false)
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
    // 火山 MediaKit 没有开放取消语义（没有任务取消接口），
    // 这里只做尽力而为：DELETE 成功或任务已不存在都当作取消完成，
    // 其它状态码按错误上报，让上层知道这次取消没有生效。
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

/// 从请求参数里读一个非空字符串。
fn param_string(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(|text| text.to_string())
}

/// 按 `a.b.c` 这样的路径依次取值，取第一个非空字符串。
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
    use crate::gateway::{test_profile, CapabilityRequest, PreparedInput, ProviderRuntime};
    use serde_json::json;
    use wiremock::matchers::{body_partial_json, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn model() -> crate::gateway::ModelConfig {
        crate::gateway::ModelConfig {
            id: "test-model".to_string(),
            display_name: "Test Model".to_string(),
            capabilities: Vec::new(),
            defaults: json!({
                "submitPath": "/api/v1/tools/enhance-video",
                "pollPath": "/api/v1/tasks/{task_id}",
                "toolVersion": "standard",
                "scene": "common"
            }),
            protocols: std::collections::HashMap::new(),
            priority: None,
            enabled: None,
            vendor: None,
        }
    }

    /// 极速版模型：走另一个提交端点，且不接受 scene / tool_version。
    fn model_fast() -> crate::gateway::ModelConfig {
        let mut item = model();
        item.defaults = json!({
            "submitPath": "/api/v1/tools/enhance-video-fast",
            "pollPath": "/api/v1/tasks/{task_id}",
            "scene": "ugc"
        });
        item
    }

    fn runtime(base_url: &str) -> ProviderRuntime {
        runtime_with(base_url, model())
    }

    fn runtime_with(base_url: &str, model: crate::gateway::ModelConfig) -> ProviderRuntime {
        let mut profile = test_profile("volc-enhance", base_url);
        profile.models = vec![model];
        ProviderRuntime {
            profile,
            api_key: "test-key".to_string(),
            protocol: "volc-enhance-video".to_string(),
        }
    }

    fn request() -> CapabilityRequest {
        CapabilityRequest {
            capability: "video.upscale".to_string(),
            model: "test-model".to_string(),
            prompt: "增强清晰度".to_string(),
            negative: None,
            params: json!({ "resolution": "1080p", "fps": 60, "bitrateLevel": "high" }),
            inputs: vec![PreparedInput {
                role: "reference_video".to_string(),
                kind: "video".to_string(),
                mime: "video/mp4".to_string(),
                value: "https://cdn.example.com/source.mp4".to_string(),
            }],
            client_request_id: "req_1".to_string(),
        }
    }

    #[tokio::test]
    async fn submit_returns_queued_task_id() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/tools/enhance-video"))
            .and(body_partial_json(json!({
                "video_url": "https://cdn.example.com/source.mp4",
                "resolution": "1080p"
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": true,
                "task_id": "amk-tool-enhance-video-1",
                "request_id": "req-1"
            })))
            .mount(&server)
            .await;
        let result = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect("submit");
        assert_eq!(result.status, "queued");
        assert_eq!(result.task_id.as_deref(), Some("amk-tool-enhance-video-1"));
        assert!(result.outputs.is_empty());
    }

    /// 没有待增强视频：提交前就要拦下，不能白跑一次远端请求。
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

    /// 提交失败也可能返回 HTTP 200：必须看 success 字段，否则会拿到一个假任务。
    #[tokio::test]
    async fn submit_reports_failure_in_body() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/tools/enhance-video"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": false,
                "task_id": "",
                "error": { "code": "InvalidParameter", "message": "video_url 不合法" }
            })))
            .mount(&server)
            .await;
        let error = execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect_err("失败响应不能当成功");
        assert_eq!(error.code, "PARAM_INVALID");
        assert_eq!(error.message, "video_url 不合法");
    }

    #[tokio::test]
    async fn poll_maps_completed_to_video_output() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/api/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": true,
                "task_id": "task-1",
                "status": "completed",
                "result": {
                    "video_url": "https://cdn.example.com/enhanced.mp4",
                    "duration": 120.5,
                    "resolution": "1080p",
                    "fps": 60
                }
            })))
            .mount(&server)
            .await;
        let status = poll(&reqwest::Client::new(), &runtime(&server.uri()), &model(), "task-1")
            .await
            .expect("poll");
        assert_eq!(status.status, "succeeded");
        assert_eq!(status.progress, Some(100.0));
        assert_eq!(status.outputs[0].kind, "video");
        assert_eq!(
            status.outputs[0].url.as_deref(),
            Some("https://cdn.example.com/enhanced.mp4")
        );
    }

    #[tokio::test]
    async fn poll_maps_failure_with_provider_message() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/api/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": true,
                "task_id": "task-1",
                "status": "failed",
                "error": { "message": "源视频无法解码" }
            })))
            .mount(&server)
            .await;
        let status = poll(&reqwest::Client::new(), &runtime(&server.uri()), &model(), "task-1")
            .await
            .expect("poll");
        assert_eq!(status.status, "failed");
        let error = status.error.expect("error");
        assert_eq!(error.code, "TASK_FAILED");
        assert_eq!(error.message, "源视频无法解码");
    }

    /// 极速版不认 scene / tool_version：带上会被上游判成参数错误。
    #[tokio::test]
    async fn fast_model_omits_scene_and_tool_version() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/tools/enhance-video-fast"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": true,
                "task_id": "amk-tool-enhance-video-fast-1"
            })))
            .mount(&server)
            .await;
        execute(
            &reqwest::Client::new(),
            &runtime_with(&server.uri(), model_fast()),
            &request(),
        )
        .await
        .expect("极速版提交");
        let requests = server.received_requests().await.expect("请求记录");
        let body: Value = serde_json::from_slice(&requests[0].body).expect("请求体");
        assert_eq!(body.get("scene"), None);
        assert_eq!(body.get("tool_version"), None);
        assert_eq!(body.get("video_url").and_then(Value::as_str), Some("https://cdn.example.com/source.mp4"));
    }

    /// 标准版要带上场景与工具版本：缺了会走到别的工具上。
    #[tokio::test]
    async fn standard_model_sends_scene_and_tool_version() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/tools/enhance-video"))
            .and(body_partial_json(json!({
                "scene": "common",
                "tool_version": "standard",
                "bitrate_level": "high",
                "fps": 60
            })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": true,
                "task_id": "amk-tool-enhance-video-2"
            })))
            .mount(&server)
            .await;
        execute(&reqwest::Client::new(), &runtime(&server.uri()), &request())
            .await
            .expect("标准版提交");
    }

    #[tokio::test]
    async fn cancel_treats_404_as_ok() {
        let server = MockServer::start().await;
        Mock::given(method("DELETE"))
            .and(path("/api/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(404))
            .mount(&server)
            .await;
        cancel(&reqwest::Client::new(), &runtime(&server.uri()), &model(), "task-1")
            .await
            .expect("cancel");
    }

    #[tokio::test]
    async fn poll_maps_success_false_to_failure() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/api/v1/tasks/task-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "success": false,
                "error": { "message": "任务不存在" }
            })))
            .mount(&server)
            .await;
        let status = poll(&reqwest::Client::new(), &runtime(&server.uri()), &model(), "task-1")
            .await
            .expect("poll");
        assert_eq!(status.status, "failed");
        let error = status.error.expect("error");
        assert_eq!(error.code, "TASK_FAILED");
        assert_eq!(error.message, "任务不存在");
    }
}
