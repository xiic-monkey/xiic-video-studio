use crate::{
    assets, db,
    production::repository::{
        list_project_assets, require_project_asset, ProductionError, ProjectAssetPage,
    },
    AppState,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::ops::Range;
use std::sync::Arc;
use std::time::Duration as StdDuration;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Rendition {
    Original,
    Thumbnail,
    Proxy,
}

impl Rendition {
    fn as_str(self) -> &'static str {
        match self {
            Self::Original => "original",
            Self::Thumbnail => "thumbnail",
            Self::Proxy => "proxy",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MediaGrant {
    pub(crate) url: String,
    pub(crate) expires_at: String,
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub(crate) enum AccessError {
    #[error("ASSET_NOT_IN_PROJECT")]
    AssetNotInProject,
    #[error("MEDIA_GRANT_EXPIRED")]
    Expired,
    #[error("MEDIA_RENDITION_MISSING")]
    MissingRendition,
    #[error("MEDIA_DB: {0}")]
    Database(String),
}

#[derive(Debug, Clone)]
pub(crate) struct AuthorizedMedia {
    pub(crate) path: std::path::PathBuf,
    pub(crate) mime: String,
    pub(crate) bytes: u64,
}

/// 媒体服务端口，由 setup 启动服务后交给 Tauri 托管。
///
/// Tauri 自定义协议只能整块返回 `Vec<u8>`，大视频一次 Range 请求就会把整段读进内存；
/// 这里改为本机回环 HTTP 服务：请求头逐字节解析，文件按 64KB 分块写出，
/// 内存占用与文件大小无关。
pub(crate) struct MediaPort(pub(crate) u16);

const MAX_REQUEST_HEAD_BYTES: usize = 8 * 1024;
const STREAM_CHUNK_BYTES: usize = 64 * 1024;

/// 启动本机回环媒体服务并返回端口；`authorize` 把 URL 里的 token 换成已授权文件。
fn spawn_media_server<F>(authorize: F) -> Result<u16, String>
where
    F: Fn(&str) -> Result<AuthorizedMedia, AccessError> + Send + Sync + 'static,
{
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|error| format!("MEDIA_SERVER_BIND: {error}"))?;
    let port = listener
        .local_addr()
        .map_err(|error| format!("MEDIA_SERVER_BIND: {error}"))?
        .port();
    let expected_host = format!("127.0.0.1:{port}");
    let authorize = Arc::new(authorize);
    std::thread::Builder::new()
        .name("frameforge-media".into())
        .spawn(move || {
            for connection in listener.incoming() {
                let Ok(stream) = connection else { continue };
                let authorize = Arc::clone(&authorize);
                let expected_host = expected_host.clone();
                let _ = std::thread::Builder::new()
                    .name("frameforge-media-conn".into())
                    .spawn(move || handle_connection(stream, &expected_host, &*authorize));
            }
        })
        .map_err(|error| format!("MEDIA_SERVER_SPAWN: {error}"))?;
    Ok(port)
}

/// 供应用启动时调用：绑定 `AppState` 授权，端口由调用方交给 `MediaPort` 托管。
pub(crate) fn start_media_server(app: AppHandle) -> Result<u16, String> {
    spawn_media_server(move |token| {
        let state = app.state::<AppState>();
        authorize_grant(&state, token)
    })
}

struct RequestHead {
    method: String,
    target: String,
    headers: Vec<(String, String)>,
}

impl RequestHead {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }
}

fn parse_request_head(bytes: &[u8]) -> Option<RequestHead> {
    let end = bytes.windows(4).position(|window| window == b"\r\n\r\n")?;
    let text = std::str::from_utf8(&bytes[..end]).ok()?;
    let mut lines = text.split("\r\n");
    let mut parts = lines.next()?.split(' ');
    let method = parts.next()?.to_string();
    let target = parts.next()?.to_string();
    let version = parts.next()?;
    if parts.next().is_some() || !version.starts_with("HTTP/1.") {
        return None;
    }
    let mut headers = Vec::new();
    for line in lines {
        let (name, value) = line.split_once(':')?;
        let name = name.trim().to_ascii_lowercase();
        if name.is_empty() {
            return None;
        }
        headers.push((name, value.trim().to_string()));
    }
    Some(RequestHead {
        method,
        target,
        headers,
    })
}

fn failure_status(error: AccessError) -> (u16, &'static str) {
    match error {
        AccessError::AssetNotInProject | AccessError::Expired => (403, "Forbidden"),
        AccessError::MissingRendition => (404, "Not Found"),
        AccessError::Database(_) => (500, "Internal Server Error"),
    }
}

fn send_status(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    extra: &[(&str, String)],
) -> std::io::Result<()> {
    let mut head = format!("HTTP/1.1 {status} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n");
    for (name, value) in extra {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    head.push_str("\r\n");
    stream.write_all(head.as_bytes())
}

fn handle_connection<F>(mut stream: TcpStream, expected_host: &str, authorize: &F)
where
    F: Fn(&str) -> Result<AuthorizedMedia, AccessError>,
{
    let _ = stream.set_read_timeout(Some(StdDuration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(StdDuration::from_secs(60)));
    let mut head = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    let complete = loop {
        match stream.read(&mut chunk) {
            Ok(0) => break false,
            Ok(read) => {
                head.extend_from_slice(&chunk[..read]);
                if head.windows(4).any(|window| window == b"\r\n\r\n") {
                    break true;
                }
                if head.len() > MAX_REQUEST_HEAD_BYTES {
                    return;
                }
            }
            Err(_) => return,
        }
    };
    if !complete {
        return;
    }
    let Some(request) = parse_request_head(&head) else {
        let _ = send_status(&mut stream, 400, "Bad Request", &[]);
        return;
    };
    if request.method != "GET" && request.method != "HEAD" {
        let _ = send_status(
            &mut stream,
            405,
            "Method Not Allowed",
            &[("Allow", "GET, HEAD".to_string())],
        );
        return;
    }
    // Host 必须正好指向本服务的回环地址：防 DNS 重绑定页面借浏览器读取本机媒体。
    let host_ok = request
        .header("host")
        .map(|value| value.eq_ignore_ascii_case(expected_host))
        .unwrap_or(false);
    if !host_ok {
        let _ = send_status(&mut stream, 403, "Forbidden", &[]);
        return;
    }
    let path = request.target.split('?').next().unwrap_or("");
    let Some(token) = path.strip_prefix('/') else {
        let _ = send_status(&mut stream, 404, "Not Found", &[]);
        return;
    };
    let media = match authorize(token) {
        Ok(media) => media,
        Err(error) => {
            let (status, reason) = failure_status(error);
            let _ = send_status(&mut stream, status, reason, &[]);
            return;
        }
    };
    let range_header = request.header("range");
    let range = match range_header {
        Some(value) => match parse_byte_range(value, media.bytes) {
            Some(range) => range,
            None => {
                let _ = send_status(
                    &mut stream,
                    416,
                    "Range Not Satisfiable",
                    &[("Content-Range", format!("bytes */{}", media.bytes))],
                );
                return;
            }
        },
        None => 0..media.bytes,
    };
    let partial = range_header.is_some();
    let length = range.end.saturating_sub(range.start);
    let mime = if media.mime.contains(['\r', '\n']) {
        "application/octet-stream".to_string()
    } else {
        media.mime.clone()
    };
    // 先打开并定位文件，失败还能回错误状态；成功后再写响应头并流式输出。
    let mut file = match std::fs::File::open(&media.path) {
        Ok(file) => file,
        Err(_) => {
            let _ = send_status(&mut stream, 404, "Not Found", &[]);
            return;
        }
    };
    if file.seek(SeekFrom::Start(range.start)).is_err() {
        let _ = send_status(&mut stream, 500, "Internal Server Error", &[]);
        return;
    }
    let mut head = String::new();
    head.push_str(if partial {
        "HTTP/1.1 206 Partial Content\r\n"
    } else {
        "HTTP/1.1 200 OK\r\n"
    });
    head.push_str(&format!("Content-Type: {mime}\r\n"));
    head.push_str("Accept-Ranges: bytes\r\n");
    head.push_str(&format!("Content-Length: {length}\r\n"));
    if partial {
        head.push_str(&format!(
            "Content-Range: bytes {}-{}/{}\r\n",
            range.start,
            range.end - 1,
            media.bytes
        ));
    }
    head.push_str("Cache-Control: no-store\r\n");
    head.push_str("X-Content-Type-Options: nosniff\r\n");
    head.push_str("Connection: close\r\n\r\n");
    if stream.write_all(head.as_bytes()).is_err() {
        return;
    }
    if request.method == "HEAD" || length == 0 {
        return;
    }
    let mut remaining = file.take(length);
    let mut buffer = vec![0u8; STREAM_CHUNK_BYTES];
    loop {
        match remaining.read(&mut buffer) {
            Ok(0) => break,
            Ok(read) => {
                if stream.write_all(&buffer[..read]).is_err() {
                    break;
                }
            }
            Err(_) => break,
        }
    }
}

fn parse_byte_range(value: &str, length: u64) -> Option<Range<u64>> {
    let range = value.strip_prefix("bytes=")?;
    if range.contains(',') {
        return None;
    }
    let (start, end) = range.split_once('-')?;
    let (start, end) = if start.is_empty() {
        let suffix: u64 = end.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        (length.saturating_sub(suffix), length)
    } else {
        let start: u64 = start.parse().ok()?;
        let end = if end.is_empty() {
            length
        } else {
            end.parse::<u64>().ok()?.checked_add(1)?.min(length)
        };
        (start, end)
    };
    (start < end && start < length).then_some(start..end)
}

pub(crate) fn open_project_media(
    state: &AppState,
    window_label: &str,
    project_id: &str,
    asset_id: &str,
    rendition: Rendition,
    port: u16,
) -> Result<MediaGrant, AccessError> {
    let path = state
        .db_path
        .lock()
        .map_err(|_| AccessError::Database("lock".into()))?
        .clone();
    let connection = db::open(&path).map_err(AccessError::Database)?;
    let asset =
        require_project_asset(&connection, project_id, asset_id).map_err(map_production_error)?;
    let relative = match rendition {
        Rendition::Original => asset.path.clone(),
        Rendition::Thumbnail => asset.thumb_path.clone().unwrap_or(asset.path.clone()),
        Rendition::Proxy => asset.proxy_path.clone().unwrap_or(asset.path.clone()),
    };
    let absolute =
        assets::absolute_path(&state.data_dir, &relative).map_err(AccessError::Database)?;
    if !absolute.is_file() {
        return Err(AccessError::MissingRendition);
    }
    let token = format!("mg_{}", uuid::Uuid::new_v4());
    let expires = Utc::now() + Duration::minutes(10);
    connection
        .execute(
            "DELETE FROM media_grants WHERE expires_at<=?1",
            [Utc::now().to_rfc3339()],
        )
        .map_err(|error| AccessError::Database(error.to_string()))?;
    connection.execute("INSERT INTO media_grants (token,window_label,project_id,asset_id,rendition,expires_at,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)", rusqlite::params![token, window_label, project_id, asset_id, rendition.as_str(), expires.to_rfc3339(), Utc::now().to_rfc3339()]).map_err(|error| AccessError::Database(error.to_string()))?;
    Ok(MediaGrant {
        url: format!("http://127.0.0.1:{port}/{token}"),
        expires_at: expires.to_rfc3339(),
    })
}

/// 校验媒体 grant：token 存在、未过期，且项目仍关联该素材。
///
/// 归属校验靠 `require_project_asset`，token 本身是不可猜测的 uuid 能力凭证。
pub(crate) fn authorize_grant(
    state: &AppState,
    token: &str,
) -> Result<AuthorizedMedia, AccessError> {
    let path = state
        .db_path
        .lock()
        .map_err(|_| AccessError::Database("lock".into()))?
        .clone();
    let connection = db::open(&path).map_err(AccessError::Database)?;
    let (project_id, asset_id, rendition, expires_at): (String, String, String, String) =
        connection
            .query_row(
                "SELECT project_id,asset_id,rendition,expires_at FROM media_grants WHERE token=?1",
                [token],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .map_err(|_| AccessError::Expired)?;
    let expires = DateTime::parse_from_rfc3339(&expires_at)
        .map_err(|_| AccessError::Expired)?
        .with_timezone(&Utc);
    if expires <= Utc::now() {
        return Err(AccessError::Expired);
    }
    let asset =
        require_project_asset(&connection, &project_id, &asset_id).map_err(map_production_error)?;
    let relative = match rendition.as_str() {
        "original" => asset.path,
        "thumbnail" => asset.thumb_path.unwrap_or(asset.path),
        "proxy" => asset.proxy_path.unwrap_or(asset.path),
        _ => return Err(AccessError::MissingRendition),
    };
    let path = assets::absolute_path(&state.data_dir, &relative).map_err(AccessError::Database)?;
    let metadata = std::fs::metadata(&path).map_err(|_| AccessError::MissingRendition)?;
    Ok(AuthorizedMedia {
        path,
        mime: asset.mime,
        bytes: metadata.len(),
    })
}

pub(crate) fn read_project_asset_text(
    state: &AppState,
    project_id: &str,
    asset_id: &str,
) -> Result<String, AccessError> {
    let path = state
        .db_path
        .lock()
        .map_err(|_| AccessError::Database("lock".into()))?
        .clone();
    let connection = db::open(&path).map_err(AccessError::Database)?;
    let asset =
        require_project_asset(&connection, project_id, asset_id).map_err(map_production_error)?;
    std::fs::read_to_string(
        assets::absolute_path(&state.data_dir, &asset.path).map_err(AccessError::Database)?,
    )
    .map_err(|error| AccessError::Database(error.to_string()))
}

pub(crate) fn list_project_media(
    state: &AppState,
    project_id: &str,
    kind: Option<&str>,
    query: Option<&str>,
    cursor: Option<&str>,
) -> Result<ProjectAssetPage, AccessError> {
    let path = state
        .db_path
        .lock()
        .map_err(|_| AccessError::Database("lock".into()))?
        .clone();
    let connection = db::open(&path).map_err(AccessError::Database)?;
    list_project_assets(&connection, project_id, kind, query, cursor).map_err(map_production_error)
}

fn map_production_error(error: ProductionError) -> AccessError {
    match error {
        ProductionError::AssetNotInProject
        | ProductionError::AssetMissing
        | ProductionError::ProjectIdRequired => AccessError::AssetNotInProject,
        ProductionError::Database(message) => AccessError::Database(message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        assets,
        production::repository::{record_asset_membership, AssetOrigin},
    };
    use serde_json::json;

    fn state() -> (tempfile::TempDir, AppState, String) {
        state_with(b"hello", "text", "text/plain")
    }

    fn state_with(bytes: &[u8], kind: &str, mime: &str) -> (tempfile::TempDir, AppState, String) {
        let dir = tempfile::tempdir().unwrap();
        let state = AppState {
            db_path: std::sync::Mutex::new(dir.path().join("db.sqlite3")),
            data_dir: dir.path().to_path_buf(),
        };
        let connection = db::open(&dir.path().join("db.sqlite3")).unwrap();
        let asset = assets::store_bytes(
            dir.path(),
            bytes,
            kind,
            mime,
            json!({"projectId":"p1"}),
        )
        .unwrap();
        connection.execute("INSERT INTO assets (id,kind,path,mime,bytes,payload,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)", rusqlite::params![asset.id,asset.kind,asset.path,asset.mime,asset.bytes,serde_json::to_string(&asset).unwrap(),asset.created_at]).unwrap();
        let tx = connection.unchecked_transaction().unwrap();
        record_asset_membership(
            &tx,
            "p1",
            &asset,
            &AssetOrigin {
                kind: "import".into(),
                reference: None,
            },
        )
        .unwrap();
        tx.commit().unwrap();
        (dir, state, asset.id)
    }

    /// 在测试里起一个绑定当前 state 的回环服务；生产走 `start_media_server`。
    fn start_test_server(state: &AppState) -> u16 {
        let db_path = state.db_path.lock().unwrap().clone();
        let data_dir = state.data_dir.clone();
        spawn_media_server(move |token| {
            let state = AppState {
                db_path: std::sync::Mutex::new(db_path.clone()),
                data_dir: data_dir.clone(),
            };
            authorize_grant(&state, token)
        })
        .expect("media server")
    }

    fn token_from_url(url: &str) -> &str {
        url.rsplit('/').next().unwrap_or(url)
    }

    fn send_request(port: u16, request: &str) -> (String, Vec<u8>) {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("connect");
        stream.write_all(request.as_bytes()).expect("write");
        let mut response = Vec::new();
        stream.read_to_end(&mut response).expect("read");
        let split = response
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .expect("response head");
        (
            String::from_utf8_lossy(&response[..split]).into_owned(),
            response[split + 4..].to_vec(),
        )
    }

    #[test]
    fn denies_unowned_hash_and_expired_grant() {
        let (_dir, state, asset_id) = state();
        assert_eq!(
            open_project_media(&state, "main", "p2", &asset_id, Rendition::Original, 0)
                .unwrap_err(),
            AccessError::AssetNotInProject
        );
        let grant =
            open_project_media(&state, "main", "p1", &asset_id, Rendition::Original, 0).unwrap();
        let token = token_from_url(&grant.url).to_string();
        let path = state.db_path.lock().unwrap().clone();
        let connection = db::open(&path).unwrap();
        connection
            .execute(
                "UPDATE media_grants SET expires_at='2000-01-01T00:00:00Z' WHERE token=?1",
                [&token],
            )
            .unwrap();
        assert_eq!(
            authorize_grant(&state, &token).unwrap_err(),
            AccessError::Expired
        );
    }

    #[test]
    fn authorizes_grant_and_reads_media_metadata() {
        let (_dir, state, asset_id) = state();
        let grant =
            open_project_media(&state, "main", "p1", &asset_id, Rendition::Original, 0).unwrap();
        let token = token_from_url(&grant.url);
        let media = authorize_grant(&state, token).unwrap();
        assert_eq!(media.bytes, 5);
        assert_eq!(media.mime, "text/plain");
        assert_eq!(
            authorize_grant(&state, "mg_missing").unwrap_err(),
            AccessError::Expired
        );
    }

    #[test]
    fn serves_media_over_loopback_http_with_ranges_and_guards() {
        let (_dir, state, asset_id) = state();
        let grant =
            open_project_media(&state, "main", "p1", &asset_id, Rendition::Original, 0).unwrap();
        let token = token_from_url(&grant.url);
        let port = start_test_server(&state);
        let host = format!("127.0.0.1:{port}");

        let (head, body) =
            send_request(port, &format!("GET /{token} HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(head.starts_with("HTTP/1.1 200 OK"), "{head}");
        assert!(head.contains("Content-Type: text/plain"), "{head}");
        assert!(head.contains("Content-Length: 5"), "{head}");
        assert!(head.contains("Accept-Ranges: bytes"), "{head}");
        assert_eq!(body, b"hello");

        let (head, body) = send_request(
            port,
            &format!("GET /{token} HTTP/1.1\r\nHost: {host}\r\nRange: bytes=1-3\r\n\r\n"),
        );
        assert!(head.starts_with("HTTP/1.1 206 Partial Content"), "{head}");
        assert!(head.contains("Content-Range: bytes 1-3/5"), "{head}");
        assert!(head.contains("Content-Length: 3"), "{head}");
        assert_eq!(body, b"ell");

        let (head, body) =
            send_request(port, &format!("HEAD /{token} HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(head.starts_with("HTTP/1.1 200 OK"), "{head}");
        assert!(head.contains("Content-Length: 5"), "{head}");
        assert!(body.is_empty());

        let (head, _) = send_request(
            port,
            &format!("GET /{token} HTTP/1.1\r\nHost: {host}\r\nRange: bytes=9-\r\n\r\n"),
        );
        assert!(head.starts_with("HTTP/1.1 416 Range Not Satisfiable"), "{head}");
        assert!(head.contains("Content-Range: bytes */5"), "{head}");

        // Host 不匹配（DNS 重绑定）直接拒绝。
        let (head, _) = send_request(
            port,
            &format!("GET /{token} HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n"),
        );
        assert!(head.starts_with("HTTP/1.1 403 Forbidden"), "{head}");

        let (head, _) =
            send_request(port, &format!("POST /{token} HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(head.starts_with("HTTP/1.1 405 Method Not Allowed"), "{head}");

        let (head, _) = send_request(
            port,
            &format!("GET /mg_missing HTTP/1.1\r\nHost: {host}\r\n\r\n"),
        );
        assert!(head.starts_with("HTTP/1.1 403 Forbidden"), "{head}");

        let (head, _) = send_request(
            port,
            &format!("GET /../{token} HTTP/1.1\r\nHost: {host}\r\n\r\n"),
        );
        assert!(head.starts_with("HTTP/1.1 403 Forbidden"), "{head}");
    }

    #[test]
    fn streams_large_media_across_chunks_without_truncation() {
        let content: Vec<u8> = (0..300_000u32).map(|value| (value % 251) as u8).collect();
        let (_dir, state, asset_id) = state_with(&content, "video", "video/mp4");
        let grant =
            open_project_media(&state, "main", "p1", &asset_id, Rendition::Original, 0).unwrap();
        let token = token_from_url(&grant.url);
        let port = start_test_server(&state);
        let host = format!("127.0.0.1:{port}");

        let (head, body) = send_request(
            port,
            &format!(
                "GET /{token} HTTP/1.1\r\nHost: {host}\r\nRange: bytes=100000-299999\r\n\r\n"
            ),
        );
        assert!(head.starts_with("HTTP/1.1 206 Partial Content"), "{head}");
        assert!(head.contains("Content-Type: video/mp4"), "{head}");
        assert!(
            head.contains("Content-Range: bytes 100000-299999/300000"),
            "{head}"
        );
        assert_eq!(body, content[100000..300000]);

        let (head, body) =
            send_request(port, &format!("GET /{token} HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(head.starts_with("HTTP/1.1 200 OK"), "{head}");
        assert!(head.contains("Content-Length: 300000"), "{head}");
        assert_eq!(body, content);
    }

    #[test]
    fn parses_only_single_byte_ranges() {
        assert_eq!(parse_byte_range("bytes=0-4", 10), Some(0..5));
        assert_eq!(parse_byte_range("bytes=5-", 10), Some(5..10));
        assert_eq!(parse_byte_range("bytes=-4", 10), Some(6..10));
        assert_eq!(parse_byte_range("bytes=10-", 10), None);
        assert_eq!(parse_byte_range("bytes=0-1,4-5", 10), None);
        assert_eq!(parse_byte_range("bytes=-0", 10), None);
        assert_eq!(parse_byte_range("bytes=7-3", 10), None);
    }
}
