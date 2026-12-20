//! Validation stricte de l'en-tête HTTP `Origin` et génération des en-têtes CORS.
//!
//! Aligné exactement sur `apps/agent/src/ws/realtimeServer.ts` :
//! - `Origin` absent ou vide autorisé (clients CLI, curl, tests, Electron) ;
//! - Origines loopback (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0` sur tout port, `http`/`https`) ;
//! - Origines RFC1918 (`10.x.x.x`, `192.168.x.x`, `172.16..31.x.x` sur tout port, `http`/`https`) ;
//! - Liste explicite supplémentaire (`--allowed-origins`, ou `"*"`).

/// Vérifie si un en-tête `Origin` est autorisé.
#[must_use]
pub fn is_allowed_origin(origin: Option<&str>, extra_allowed: &[String]) -> bool {
    let Some(raw) = origin else {
        return true;
    };
    if raw.is_empty() {
        return true;
    }
    if extra_allowed.iter().any(|entry| entry == "*" || entry == raw) {
        return true;
    }
    is_loopback_or_private_origin(raw)
}

fn is_loopback_or_private_origin(origin: &str) -> bool {
    let rest = if origin.len() >= 7 && origin[..7].eq_ignore_ascii_case("http://") {
        &origin[7..]
    } else if origin.len() >= 8 && origin[..8].eq_ignore_ascii_case("https://") {
        &origin[8..]
    } else {
        return false;
    };

    if rest.is_empty()
        || rest.bytes().any(|b| {
            matches!(b, b'/' | b'?' | b'#' | b'@' | b' ' | b'\t' | b'\r' | b'\n')
        })
    {
        return false;
    }

    if let Some(after_v6) = rest.strip_prefix("[::1]") {
        return match after_v6 {
            "" => true,
            _ => match after_v6.strip_prefix(':') {
                Some(port) => !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()),
                None => false,
            },
        };
    }

    let (host, opt_port) = match rest.split_once(':') {
        Some((h, p)) => (h, Some(p)),
        None => (rest, None),
    };

    if let Some(port) = opt_port {
        if port.is_empty() || !port.bytes().all(|b| b.is_ascii_digit()) {
            return false;
        }
    }

    if host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" || host == "0.0.0.0" {
        return true;
    }

    is_rfc1918_ipv4(host)
}

fn is_rfc1918_ipv4(host: &str) -> bool {
    let mut parts = host.split('.');
    let (Some(a), Some(b), Some(c), Some(d), None) = (
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
    ) else {
        return false;
    };

    let parse_octet = |s: &str| -> Option<u8> {
        if s.is_empty() || s.len() > 3 || !s.bytes().all(|ch| ch.is_ascii_digit()) {
            return None;
        }
        s.parse::<u8>().ok()
    };

    let (Some(o1), Some(o2), Some(_o3), Some(_o4)) = (
        parse_octet(a),
        parse_octet(b),
        parse_octet(c),
        parse_octet(d),
    ) else {
        return false;
    };

    o1 == 10 || (o1 == 192 && o2 == 168) || (o1 == 172 && (16..=31).contains(&o2))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_missing_and_loopback_origins() {
        assert!(is_allowed_origin(None, &[]));
        assert!(is_allowed_origin(Some(""), &[]));
        assert!(is_allowed_origin(Some("http://localhost:5173"), &[]));
        assert!(is_allowed_origin(Some("HTTPS://LOCALHOST"), &[]));
        assert!(is_allowed_origin(Some("http://127.0.0.1:4173"), &[]));
        assert!(is_allowed_origin(Some("http://[::1]:5173"), &[]));
        assert!(is_allowed_origin(Some("http://[::1]"), &[]));
        assert!(is_allowed_origin(Some("http://0.0.0.0:5173"), &[]));
    }

    #[test]
    fn allows_rfc1918_origins() {
        assert!(is_allowed_origin(Some("http://10.0.0.5:5173"), &[]));
        assert!(is_allowed_origin(Some("https://192.168.1.20:8443"), &[]));
        assert!(is_allowed_origin(Some("http://172.16.0.1:5173"), &[]));
        assert!(is_allowed_origin(Some("http://172.31.255.254"), &[]));
    }

    #[test]
    fn rejects_external_and_spoofed_origins() {
        assert!(!is_allowed_origin(Some("https://evil.example"), &[]));
        assert!(!is_allowed_origin(Some("http://localhost.evil.com"), &[]));
        assert!(!is_allowed_origin(Some("http://127.0.0.1.evil.com"), &[]));
        assert!(!is_allowed_origin(Some("http://172.15.0.1:5173"), &[]));
        assert!(!is_allowed_origin(Some("http://172.32.0.1:5173"), &[]));
        assert!(!is_allowed_origin(Some("http://192.169.1.1:5173"), &[]));
        assert!(!is_allowed_origin(Some("http://localhost/path"), &[]));
        assert!(!is_allowed_origin(Some("null"), &[]));
        assert!(!is_allowed_origin(Some("ftp://localhost:5173"), &[]));
    }

    #[test]
    fn honors_extra_allowed_origins() {
        let extra = vec!["https://basin.lab.local".to_string()];
        assert!(is_allowed_origin(Some("https://basin.lab.local"), &extra));
        assert!(!is_allowed_origin(Some("https://evil.example"), &extra));
        assert!(is_allowed_origin(
            Some("https://evil.example"),
            &["*".to_string()]
        ));
    }
}
