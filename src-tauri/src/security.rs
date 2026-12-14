use crate::gateway::AppError;

pub fn validate_remote_url(value: &str) -> Result<reqwest::Url, AppError> {
    let url = reqwest::Url::parse(value)
        .map_err(|_| AppError::new("PARAM_URL_INVALID", "远端 URL 格式无效", false))?;
    if url.scheme() != "https" {
        return Err(AppError::new("PARAM_URL_INSECURE", "只允许 https 远端地址", false));
    }
    // URL 里带 userinfo（https://user:pass@host/）会把密码带进请求错误的文案里，
    // 而错误文案会落库并出现在界面上。密钥只应该走请求头。
    if !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::new("PARAM_URL_INVALID", "远端 URL 不允许携带用户名或密码", false));
    }
    // url.host_str() 对 IPv6 返回带方括号的切片（如 `[::1]`），先剥掉方括号再解析，
    // 否则 IPv6 字面量永远 parse 失败、绕过私网检查。
    let raw_host = url.host_str().unwrap_or("");
    let host = raw_host
        .strip_prefix('[')
        .and_then(|inner| inner.strip_suffix(']'))
        .unwrap_or(raw_host)
        .to_ascii_lowercase();
    if host == "localhost" || host.ends_with(".localhost") {
        return Err(AppError::new("PARAM_URL_PRIVATE", "禁止访问 localhost", false));
    }
    if let Ok(ip) = host.parse::<std::net::IpAddr>() {
        let private = match ip {
            std::net::IpAddr::V4(v4) => is_blocked_ipv4(v4),
            std::net::IpAddr::V6(v6) => is_blocked_ipv6(v6),
        };
        if private {
            return Err(AppError::new("PARAM_URL_PRIVATE", "禁止访问私网地址", false));
        }
    }
    Ok(url)
}

fn is_blocked_ipv4(v4: std::net::Ipv4Addr) -> bool {
    v4.is_private() || v4.is_loopback() || v4.is_link_local() || v4.is_unspecified()
}

fn is_blocked_ipv6(v6: std::net::Ipv6Addr) -> bool {
    if v6.is_loopback() || v6.is_unspecified() {
        return true;
    }
    let first = v6.segments()[0];
    // fc00::/7：IPv6 唯一本地地址（私网）。
    if first & 0xfe00 == 0xfc00 {
        return true;
    }
    // fe80::/10：链路本地地址。
    if first & 0xffc0 == 0xfe80 {
        return true;
    }
    // IPv4-mapped（::ffff:a.b.c.d）与兼容写法也要按内嵌 IPv4 的私网规则拦截。
    if let Some(v4) = v6.to_ipv4_mapped().or_else(|| v6.to_ipv4()) {
        return is_blocked_ipv4(v4);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_private_and_local_targets() {
        assert!(validate_remote_url("http://127.0.0.1/a").is_err());
        assert!(validate_remote_url("http://localhost/a").is_err());
        assert!(validate_remote_url("http://192.168.1.2/a").is_err());
        assert!(validate_remote_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn accepts_public_https() {
        assert!(validate_remote_url("https://cdn.example.com/a.png").is_ok());
    }

    #[test]
    fn rejects_private_and_local_ipv6_targets() {
        for url in [
            "https://[::1]/a",
            "https://[::]/a",
            "https://[fc00::1]/a",
            "https://[fd12:3456::1]/a",
            "https://[fe80::1]/a",
            "https://[::ffff:127.0.0.1]/a",
            "https://[::ffff:192.168.1.1]/a",
            "https://[::ffff:10.0.0.1]/a",
        ] {
            assert!(validate_remote_url(url).is_err(), "{url} 必须拒绝");
        }
        assert!(validate_remote_url("https://[2606:4700:4700::1111]/a").is_ok());
    }

    /// URL 里带 userinfo 会把密码带进请求错误的文案（错误文案会落库并显示在界面上）。
    #[test]
    fn rejects_urls_carrying_credentials() {
        let error = validate_remote_url("https://user:pass@cdn.example.com/a.png")
            .expect_err("带 userinfo 的 URL 必须拒绝");
        assert_eq!(error.code, "PARAM_URL_INVALID");
        assert!(validate_remote_url("https://cdn.example.com/a.png").is_ok());
    }
}
