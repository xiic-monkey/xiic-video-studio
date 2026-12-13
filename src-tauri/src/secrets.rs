//! 供应商 API Key 的存取。
//!
//! 密钥存在项目 sqlite 的 `provider_secrets` 表里，明文只留在本机数据库中，
//! 前端拿不到（只拿到 `hasSecret` 布尔位）。
//!
//! 为什么不用系统钥匙串：钥匙串的通用密码项按**调用方代码签名**授权，
//! 开发期每次重新编译都会换掉二进制签名（cdhash），于是钥匙串认为「换了个程序」，
//! 每次启动都要重新弹窗要登录密码，而且授权列表会越堆越长。
//! 放在自己的库里没有这个问题，也少一层系统依赖。

use rusqlite::{params, Connection};

/// 密钥引用（表主键）。
///
/// 沿用钥匙串时代的命名，`provider/{providerId}/key/{keyId}`，
/// 旧版单 Key 供应商用 `provider/{providerId}`。存量 profile 里的
/// `keyRef` 字段不用改，直接当主键用。
pub fn key_ref(provider_id: &str, key_id: &str) -> String {
    format!("provider/{provider_id}/key/{key_id}")
}

/// 旧版单 Key 供应商的密钥引用。
pub fn legacy_key_ref(provider_id: &str) -> String {
    format!("provider/{provider_id}")
}

/// 读一个密钥。不存在返回 None。
pub fn read(connection: &Connection, key_ref: &str) -> Option<String> {
    connection
        .query_row(
            "SELECT secret FROM provider_secrets WHERE key_ref=?1",
            [key_ref],
            |row| row.get::<_, String>(0),
        )
        .ok()
}

/// 写一个密钥。
pub fn write(connection: &Connection, key_ref: &str, secret: &str) -> Result<(), String> {
    connection
        .execute(
            "INSERT INTO provider_secrets (key_ref, secret, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key_ref) DO UPDATE SET secret=excluded.secret, updated_at=excluded.updated_at",
            params![key_ref, secret, chrono::Utc::now().to_rfc3339()],
        )
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// 删一个密钥。删不存在的也算成功。
pub fn delete(connection: &Connection, key_ref: &str) -> Result<(), String> {
    connection
        .execute(
            "DELETE FROM provider_secrets WHERE key_ref=?1",
            [key_ref],
        )
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// 删掉某家供应商名下的全部密钥。
///
/// 按前缀删而不是逐个 key_id 删：profile 里可能只剩 auth.keyRef 这类旧引用，
/// 逐个删会漏，残留的密钥就再也清理不掉了。
pub fn delete_provider(connection: &Connection, provider_id: &str) -> Result<(), String> {
    let prefix = format!("provider/{provider_id}");
    connection
        .execute(
            "DELETE FROM provider_secrets WHERE key_ref=?1 OR key_ref LIKE ?2",
            params![prefix, format!("{prefix}/key/%")],
        )
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// 库里所有密钥明文。
///
/// 供导出时精确抹除残留的密钥值用：直接用库里的真实值去替换，
/// 所以不会误伤用户正文。读不到就返回空，不让导出失败。
pub fn all_values(connection: &Connection) -> Vec<String> {
    let Ok(mut statement) = connection.prepare("SELECT secret FROM provider_secrets") else {
        return Vec::new();
    };
    let rows = match statement.query_map([], |row| row.get::<_, String>(0)) {
        Ok(rows) => rows,
        Err(_) => return Vec::new(),
    };
    rows.filter_map(|row| row.ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seeded() -> (tempfile::TempDir, Connection) {
        let dir = tempfile::tempdir().expect("tempdir");
        let connection = crate::db::open(&dir.path().join("db.sqlite3")).expect("open");
        (dir, connection)
    }

    #[test]
    fn writes_reads_and_deletes_secret() {
        let (_dir, connection) = seeded();
        assert_eq!(read(&connection, "provider/a/key/default"), None);
        write(&connection, "provider/a/key/default", "sk-secret").expect("write");
        assert_eq!(
            read(&connection, "provider/a/key/default").as_deref(),
            Some("sk-secret")
        );
        // 覆盖写而不是报错：重新填一次密钥是正常操作。
        write(&connection, "provider/a/key/default", "sk-new").expect("rewrite");
        assert_eq!(
            read(&connection, "provider/a/key/default").as_deref(),
            Some("sk-new")
        );
        delete(&connection, "provider/a/key/default").expect("delete");
        assert_eq!(read(&connection, "provider/a/key/default"), None);
    }

    #[test]
    fn delete_provider_removes_legacy_and_multi_key_refs() {
        let (_dir, connection) = seeded();
        write(&connection, "provider/a", "old-style").expect("write");
        write(&connection, "provider/a/key/default", "new-style").expect("write");
        write(&connection, "provider/a/key/backup", "backup").expect("write");
        write(&connection, "provider/b/key/default", "other-provider").expect("write");

        delete_provider(&connection, "a").expect("delete");

        assert_eq!(read(&connection, "provider/a"), None);
        assert_eq!(read(&connection, "provider/a/key/default"), None);
        assert_eq!(read(&connection, "provider/a/key/backup"), None);
        // 别家供应商的密钥不能被误删。
        assert_eq!(
            read(&connection, "provider/b/key/default").as_deref(),
            Some("other-provider")
        );
    }

    #[test]
    fn delete_provider_does_not_hit_prefix_lookalikes() {
        let (_dir, connection) = seeded();
        // provider_id 是 "a" 时，provider/ab 不该被顺手删掉。
        write(&connection, "provider/ab/key/default", "keep").expect("write");
        delete_provider(&connection, "a").expect("delete");
        assert_eq!(
            read(&connection, "provider/ab/key/default").as_deref(),
            Some("keep")
        );
    }

    #[test]
    fn all_values_lists_every_secret() {
        let (_dir, connection) = seeded();
        write(&connection, "provider/a/key/default", "one").expect("write");
        write(&connection, "provider/b/key/default", "two").expect("write");
        let mut values = all_values(&connection);
        values.sort();
        assert_eq!(values, vec!["one".to_string(), "two".to_string()]);
    }
}
