use rusqlite::{Connection, TransactionBehavior};
use std::{path::{Path, PathBuf}, time::Duration};

const MIGRATION_1: &str = r#"
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
  payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_by_project ON generation_jobs(project_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS provider_settings (
  provider_id TEXT PRIMARY KEY, base_url TEXT NOT NULL, model TEXT NOT NULL,
  text_model TEXT, voice TEXT
);
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS studio_projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, payload TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL,
  payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS boards_by_project ON boards(project_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, board_id TEXT NOT NULL, node_id TEXT NOT NULL,
  status TEXT NOT NULL, cache_key TEXT NOT NULL, payload TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS runs_by_board ON runs(board_id, created_at DESC);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL, provider_id TEXT NOT NULL, capability TEXT NOT NULL,
  remote_task_id TEXT, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  next_poll_at TEXT, payload TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_by_status ON jobs(status, next_poll_at);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, mime TEXT NOT NULL,
  bytes INTEGER NOT NULL, width INTEGER, height INTEGER, duration REAL,
  payload TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_profiles (
  id TEXT PRIMARY KEY, adapter TEXT NOT NULL, base_url TEXT NOT NULL,
  enabled INTEGER NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL
);
"#;

const PRODUCTION_SCHEMA: &str = include_str!("db/migration_2.sql");
const SCHEMA_VERSION: i64 = 5;

/// 供应商密钥表。
///
/// 不走 `SCHEMA_VERSION` 迁移：`migrate()` 在版本不匹配时会 DROP 全部表，
/// 升级一次就等于清空用户数据。这张表用独立的 `CREATE TABLE IF NOT EXISTS` 建，
/// 旧库打开时直接补上，已有数据不受影响。
const SECRETS_SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS provider_secrets (
  key_ref TEXT PRIMARY KEY, secret TEXT NOT NULL, updated_at TEXT NOT NULL
);
"#;

/// 用户自建的提示词模板。
///
/// 同样不走 `SCHEMA_VERSION` 迁移：迁移不匹配时会清库，
/// 用户攒下来的模板不该被一次升级抹掉。
/// 这张表用独立的 `CREATE TABLE IF NOT EXISTS` 建，旧库打开时补上。
const PROMPT_TEMPLATES_SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS prompt_templates (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, body TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
"#;

pub fn open(path: &Path) -> Result<Connection, String> {
    let mut connection = Connection::open(path).map_err(|error| error.to_string())?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| error.to_string())?;
    connection
        .execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
        .map_err(|error| error.to_string())?;
    migrate(&mut connection)?;
    // 密钥表独立于版本迁移：migrate() 会清库，不能把新表挂在版本号上。
    connection
        .execute_batch(SECRETS_SCHEMA)
        .map_err(|error| error.to_string())?;
    // 提示词模板同理：用户自己攒的东西不能被版本迁移清掉。
    connection
        .execute_batch(PROMPT_TEMPLATES_SCHEMA)
        .map_err(|error| error.to_string())?;
    // 库里有 API Key 明文：只有当前用户能读。
    // WAL 模式的附属文件（-wal / -shm）同样要收紧，否则密钥会从旁路文件泄露。
    restrict_permissions(path);
    Ok(connection)
}

/// 把数据库及其 WAL 附属文件限制为仅当前用户可读写。
///
/// 失败不阻断：权限收紧是加固，不是功能前提。
#[cfg(unix)]
fn restrict_permissions(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    let target = std::fs::Permissions::from_mode(0o600);
    for candidate in [
        path.to_path_buf(),
        PathBuf::from(format!("{}-wal", path.display())),
        PathBuf::from(format!("{}-shm", path.display())),
    ] {
        if let Ok(metadata) = std::fs::metadata(&candidate) {
            let _ = std::fs::set_permissions(&candidate, target.clone());
            let _ = metadata;
        }
    }
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &Path) {}

fn migrate(connection: &mut Connection) -> Result<(), String> {
    let version: i64 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if version > SCHEMA_VERSION {
        return Err(format!(
            "Database version {version} is newer than this application supports"
        ));
    }
    if version == SCHEMA_VERSION {
        return Ok(());
    }
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let current: i64 = transaction
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if current == SCHEMA_VERSION {
        return transaction.commit().map_err(|error| error.to_string());
    }
    if current > SCHEMA_VERSION {
        return Err(format!(
            "Database version {current} is newer than this application supports"
        ));
    }
    transaction
        .execute_batch("PRAGMA defer_foreign_keys = ON;")
        .map_err(|error| error.to_string())?;
    let tables = {
        let mut statement = transaction
            .prepare(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        rows
    };
    for table in tables {
        // 密钥表与提示词模板表独立于版本迁移，清库时保留：
        // 前者丢了等于清空用户的 API Key，后者丢了是用户自己攒的模板。
        if table == "provider_secrets" || table == "prompt_templates" {
            continue;
        }
        let quoted = table.replace('"', "\"\"");
        transaction
            .execute_batch(&format!("DROP TABLE \"{quoted}\";"))
            .map_err(|error| error.to_string())?;
    }
    transaction
        .execute_batch(MIGRATION_1)
        .map_err(|error| error.to_string())?;
    transaction
        .execute_batch(PRODUCTION_SCHEMA)
        .map_err(|error| error.to_string())?;
    transaction
        .pragma_update(None, "user_version", SCHEMA_VERSION)
        .map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn v1_fixture(path: &Path) -> Connection {
        let connection = Connection::open(path).unwrap();
        connection
            .execute_batch("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;")
            .unwrap();
        connection.execute_batch(MIGRATION_1).unwrap();
        connection.pragma_update(None, "user_version", 1).unwrap();
        connection
    }

    #[test]
    fn creates_schema_and_is_idempotent() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("frameforge.sqlite3");
        let connection = open(&path).expect("open");
        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("version");
        assert_eq!(version, SCHEMA_VERSION);
        for table in [
            "studio_projects",
            "boards",
            "runs",
            "jobs",
            "assets",
            "provider_profiles",
            "projects",
        ] {
            let count: i64 = connection
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .expect("table count");
            assert_eq!(count, 1, "missing table {table}");
        }
        drop(connection);
        let reopened = open(&path).expect("reopen");
        let version: i64 = reopened
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("version");
        assert_eq!(version, SCHEMA_VERSION);
    }

    #[test]
    fn replaces_unreleased_v1_data_with_current_schema() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("frameforge.sqlite3");
        let old = v1_fixture(&path);
        old.execute("INSERT INTO studio_projects (id,name,payload,created_at,updated_at) VALUES ('old','Old','{}','2026-01-01','2026-01-01')", []).unwrap();
        old.execute(
            "INSERT INTO runs (id,project_id,board_id,node_id,status,cache_key,payload,created_at,updated_at) VALUES ('r1','p2','b2','n','succeeded','c',?1,'2026-01-01','2026-01-01')",
            [json!({"inputAssetIds": ["shared"], "outputAssetIds": []}).to_string()],
        ).unwrap();
        let migrated = open(&path).unwrap();
        assert_eq!(
            migrated
                .pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))
                .unwrap(),
            SCHEMA_VERSION
        );
        assert_eq!(
            migrated
                .query_row("SELECT COUNT(*) FROM studio_projects", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            migrated
                .query_row("SELECT COUNT(*) FROM runs", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            migrated
                .query_row("SELECT COUNT(*) FROM project_assets", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
        drop(migrated);
        let reopened = open(&path).unwrap();
        assert_eq!(
            reopened
                .query_row("SELECT COUNT(*) FROM studio_projects", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
    }

    /// 版本迁移会清空旧表重建，但供应商密钥表必须保留。
    #[test]
    fn migration_keeps_provider_secrets() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("frameforge.sqlite3");
        let old = v1_fixture(&path);
        old.execute_batch(SECRETS_SCHEMA).unwrap();
        old.execute(
            "INSERT INTO provider_secrets (key_ref, secret, updated_at) VALUES ('provider/a/key/default','sk-keep-me','2026-01-01')",
            [],
        )
        .unwrap();
        drop(old);

        let migrated = open(&path).unwrap();
        let secret: String = migrated
            .query_row(
                "SELECT secret FROM provider_secrets WHERE key_ref='provider/a/key/default'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(secret, "sk-keep-me");
        assert_eq!(
            migrated
                .query_row("SELECT COUNT(*) FROM studio_projects", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            0,
            "其它旧表仍按原行为清空重建"
        );
    }

    /// 版本迁移也不能把用户自建的提示词模板清掉。
    #[test]
    fn migration_keeps_prompt_templates() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("frameforge.sqlite3");
        let old = v1_fixture(&path);
        old.execute_batch(PROMPT_TEMPLATES_SCHEMA).unwrap();
        old.execute(
            "INSERT INTO prompt_templates (id, name, body, created_at, updated_at) VALUES ('t1','雨夜','雨夜街道','2026-01-01','2026-01-01')",
            [],
        )
        .unwrap();
        drop(old);

        let migrated = open(&path).unwrap();
        let body: String = migrated
            .query_row("SELECT body FROM prompt_templates WHERE id='t1'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(body, "雨夜街道");
    }
}
