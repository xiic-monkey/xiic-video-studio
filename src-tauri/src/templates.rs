use rusqlite::{params, Connection};
use serde_json::{json, Value};

/// 用户自建的提示词模板。
///
/// 模板是「一整段可复用的提示词」：起个名字、存进库、
/// 在任意节点上一键插入。内置的槽位预设管的是画面风格这一层，
/// 模板管的是用户自己写的那段描述 —— 两回事，都得有。
///
/// 模板是跨项目的个人素材，所以不带 project_id：
/// 换一部片子、换个设备，攒下的那几段常用描述还该在。
///
/// 落库字段只有四个：id、名字、正文、时间。
/// 剩下的（插入到哪个节点、用了几次）属于使用记录，不是模板本身，
/// 不进库 —— 模板要能被随时改，改了就该是新的。

/// 列出全部模板，按更新时间倒序：刚改过的排前面。
pub fn list(connection: &Connection) -> Result<Vec<Value>, String> {
    let mut statement = connection
        .prepare("SELECT id, name, body, created_at, updated_at FROM prompt_templates ORDER BY updated_at DESC")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "name": row.get::<_, String>(1)?,
                "body": row.get::<_, String>(2)?,
                "createdAt": row.get::<_, String>(3)?,
                "updatedAt": row.get::<_, String>(4)?,
            }))
        })
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

/// 新建或更新一个模板。
///
/// 同 id 就是覆盖：前端改完名字或正文直接存，不用先删再存。
pub fn save(connection: &Connection, template: &Value, now: &str) -> Result<(), String> {
    let id = template
        .get("id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("模板缺少 id")?
        .to_string();
    let name = template
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("模板需要名字")?
        .to_string();
    let body = template
        .get("body")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("模板内容为空")?
        .to_string();
    // created_at 保留原来的：覆盖保存不该把创建时间也抹成现在。
    let created_at = connection
        .query_row(
            "SELECT created_at FROM prompt_templates WHERE id = ?1",
            params![id],
            |row| row.get::<_, String>(0),
        )
        .unwrap_or_else(|_| now.to_string());
    connection
        .execute(
            "INSERT INTO prompt_templates (id, name, body, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, body = excluded.body, updated_at = excluded.updated_at",
            params![id, name, body, created_at, now],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// 删掉一个模板。
pub fn delete(connection: &Connection, id: &str) -> Result<(), String> {
    let id = id.trim();
    if id.is_empty() {
        return Err("模板 id 不能为空".to_string());
    }
    connection
        .execute("DELETE FROM prompt_templates WHERE id = ?1", params![id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn connection() -> Connection {
        let connection = Connection::open_in_memory().expect("内存库");
        connection
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS prompt_templates (
                   id TEXT PRIMARY KEY, name TEXT NOT NULL, body TEXT NOT NULL,
                   created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                 );",
            )
            .expect("建表");
        connection
    }

    #[test]
    fn saves_and_lists_templates() {
        let connection = connection();
        save(
            &connection,
            &json!({ "id": "t1", "name": "雨夜街道", "body": "雨夜，霓虹反光" }),
            "2026-01-01T00:00:00Z",
        )
        .expect("保存");
        let items = list(&connection).expect("列出");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["name"], "雨夜街道");
        assert_eq!(items[0]["body"], "雨夜，霓虹反光");
    }

    #[test]
    fn same_id_overwrites_and_keeps_created_at() {
        let connection = connection();
        save(
            &connection,
            &json!({ "id": "t1", "name": "旧名", "body": "旧正文" }),
            "2026-01-01T00:00:00Z",
        )
        .expect("保存");
        save(
            &connection,
            &json!({ "id": "t1", "name": "新名", "body": "新正文" }),
            "2026-02-02T00:00:00Z",
        )
        .expect("覆盖保存");
        let items = list(&connection).expect("列出");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["name"], "新名");
        assert_eq!(items[0]["createdAt"], "2026-01-01T00:00:00Z");
        assert_eq!(items[0]["updatedAt"], "2026-02-02T00:00:00Z");
    }

    #[test]
    fn rejects_empty_name_and_body() {
        let connection = connection();
        assert!(save(&connection, &json!({ "id": "t1", "name": "  ", "body": "正文" }), "now").is_err());
        assert!(save(&connection, &json!({ "id": "t1", "name": "名字", "body": " " }), "now").is_err());
        assert!(save(&connection, &json!({ "name": "名字", "body": "正文" }), "now").is_err());
    }

    #[test]
    fn deletes_template() {
        let connection = connection();
        save(
            &connection,
            &json!({ "id": "t1", "name": "名字", "body": "正文" }),
            "now",
        )
        .expect("保存");
        delete(&connection, "t1").expect("删除");
        assert!(list(&connection).expect("列出").is_empty());
    }
}
