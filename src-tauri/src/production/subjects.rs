use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SubjectVersion { pub subject_id: String, pub ordinal: i64, pub descriptor: String, pub references: Vec<Value> }

pub(crate) fn create_subject_version(connection: &rusqlite::Connection, version: &SubjectVersion) -> Result<(), String> {
    connection.execute("INSERT INTO subject_versions (subject_id,ordinal,payload,created_at) VALUES (?1,?2,?3,datetime('now'))", params![version.subject_id, version.ordinal, serde_json::to_string(version).map_err(|e| e.to_string())?]).map_err(|error| if error.to_string().contains("UNIQUE") { "SUBJECT_VERSION_IMMUTABLE".into() } else { error.to_string() })?;
    Ok(())
}

#[allow(dead_code)]
pub(crate) fn latest_subject_version(connection: &rusqlite::Connection, subject_id: &str) -> Result<Option<SubjectVersion>, String> {
    connection.query_row("SELECT payload FROM subject_versions WHERE subject_id=?1 ORDER BY ordinal DESC LIMIT 1", [subject_id], |row| row.get::<_, String>(0)).optional().map_err(|e| e.to_string()).and_then(|payload| payload.map(|text| serde_json::from_str(&text).map_err(|e| e.to_string())).transpose())
}

/// 列出项目里某个主体的全部版本。
///
/// 版本是不可变的，所以每一版都要能单独读出来 ——
/// 界面上要显示「这一版挂了哪些参考图」，就不能只看当前版本。
/// 主体必须属于这个项目，否则返回空。
pub(crate) fn list_versions(connection: &rusqlite::Connection, project_id: &str, subject_id: &str) -> Result<Vec<Value>, String> {
    let owned: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM project_entities WHERE id=?1 AND project_id=?2 AND kind='subject' AND archived_at IS NULL)",
            params![subject_id, project_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if !owned {
        return Ok(Vec::new());
    }
    let mut statement = connection
        .prepare("SELECT ordinal,payload FROM subject_versions WHERE subject_id=?1 ORDER BY ordinal ASC")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map(params![subject_id], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)))
        .map_err(|error| error.to_string())?;
    rows.map(|row| {
        let (ordinal, payload) = row.map_err(|error| error.to_string())?;
        let value: Value = serde_json::from_str(&payload).map_err(|error| error.to_string())?;
        Ok(serde_json::json!({
            "subjectId": subject_id,
            "ordinal": ordinal,
            "descriptor": value["descriptor"].as_str().unwrap_or_default(),
            "references": value["references"].clone(),
        }))
    })
    .collect()
}

#[cfg(test)] mod tests {
    use super::*;
    use crate::db;

    #[test]
    fn subject_versions_are_immutable() {
        let dir = tempfile::tempdir().unwrap();
        let c = db::open(&dir.path().join("db.sqlite3")).unwrap();
        let v = SubjectVersion { subject_id: "s".into(), ordinal: 1, descriptor: "hero".into(), references: vec![] };
        create_subject_version(&c, &v).unwrap();
        assert_eq!(create_subject_version(&c, &v).unwrap_err(), "SUBJECT_VERSION_IMMUTABLE");
    }

    #[test]
    fn lists_every_version_with_its_references() {
        let dir = tempfile::tempdir().unwrap();
        let c = db::open(&dir.path().join("db.sqlite3")).unwrap();
        c.execute("INSERT INTO project_entities (id,project_id,kind,schema_version,revision,payload,updated_at) VALUES ('s1','p','subject',1,1,'{}','now')", []).unwrap();
        create_subject_version(&c, &SubjectVersion { subject_id: "s1".into(), ordinal: 1, descriptor: "第一版".into(), references: vec![serde_json::json!({"assetId":"asset_1"})] }).unwrap();
        create_subject_version(&c, &SubjectVersion { subject_id: "s1".into(), ordinal: 2, descriptor: "第二版".into(), references: vec![] }).unwrap();

        let versions = list_versions(&c, "p", "s1").unwrap();
        assert_eq!(versions.len(), 2);
        assert_eq!(versions[0]["ordinal"], 1);
        assert_eq!(versions[0]["descriptor"], "第一版");
        assert_eq!(versions[0]["references"][0]["assetId"], "asset_1");
        assert_eq!(versions[1]["ordinal"], 2);
        assert_eq!(versions[1]["references"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn refuses_to_list_versions_of_a_foreign_or_missing_subject() {
        let dir = tempfile::tempdir().unwrap();
        let c = db::open(&dir.path().join("db.sqlite3")).unwrap();
        c.execute("INSERT INTO project_entities (id,project_id,kind,schema_version,revision,payload,updated_at) VALUES ('s1','p','subject',1,1,'{}','now')", []).unwrap();
        create_subject_version(&c, &SubjectVersion { subject_id: "s1".into(), ordinal: 1, descriptor: "第一版".into(), references: vec![] }).unwrap();
        // 别的项目看不到这个主体的版本。
        assert!(list_versions(&c, "other", "s1").unwrap().is_empty());
        assert!(list_versions(&c, "p", "missing").unwrap().is_empty());
    }
}
