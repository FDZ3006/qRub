// Anonymous Windows transport. Only explicitly supported public catalogs and
// artwork hosts, no ambient account, arbitrary port, redirect or local URL.
use crate::Result;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    ffi::c_void,
    ptr::{null, null_mut},
};
use url::Url;
use windows_sys::Win32::Networking::WinHttp::*;
const ERR: &str = "unavailable";
fn target(raw: &str, image: bool) -> Result<(String, String)> {
    let u = Url::parse(raw).map_err(|_| ERR)?;
    let host = u.host_str().ok_or(ERR)?;
    if raw.len() > 2048
        || u.scheme() != "https"
        || u.port().is_some()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.fragment().is_some()
    {
        return Err(ERR);
    }
    let path = u.path();
    let allowed = if image {
        u.query().is_none()
            && match host {
                "uploads.mangadex.org" => path.starts_with("/covers/"),
                "covers.openlibrary.org" => path.starts_with("/b/"),
                "cdn.ikiru.app"
                | "shared-comic.pstatic.net"
                | "webtoon-phinf.pstatic.net"
                | "www.mgeko.cc"
                | "mgeko.cc" => {
                    path.to_lowercase().ends_with(".jpg")
                        || path.to_lowercase().ends_with(".png")
                        || path.to_lowercase().ends_with(".webp")
                }
                _ => false,
            }
    } else {
        match host {
            "api.mangadex.org" => {
                path.starts_with("/manga/") && path[7..].trim_end_matches("/feed").len() == 36
            }
            "www.mgeko.cc" | "mgeko.cc" | "ikiru.id" | "ikiru.ws" | "flamecomics.xyz" => {
                u.query().is_none()
                    && matches!(
                        path.trim_matches('/')
                            .split('/')
                            .collect::<Vec<_>>()
                            .as_slice(),
                        ["series" | "manga" | "komik", _]
                    )
            }
            _ => false,
        }
    };
    if !allowed {
        return Err(ERR);
    }
    Ok((host.into(), u[url::Position::BeforePath..].into()))
}
struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn handle(h: *mut c_void) -> Result<Handle> {
    if h.is_null() {
        Err(ERR)
    } else {
        Ok(Handle(h))
    }
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
pub fn get(raw: String, image: bool) -> Result<String> {
    let (host, path) = target(&raw, image)?;
    // SAFETY: synchronous handles live through the last read. Buffers passed to
    // WinHTTP have the specified byte lengths and no pointers escape this scope.
    unsafe {
        let session = handle(WinHttpOpen(
            wide("qRub/0.2 (+https://github.com/FDZ3006/qRub)").as_ptr(),
            WINHTTP_ACCESS_TYPE_NO_PROXY,
            null(),
            null(),
            0,
        ))?;
        if WinHttpSetTimeouts(session.0, 5000, 5000, 5000, 8500) == 0 {
            return Err(ERR);
        }
        let conn = handle(WinHttpConnect(session.0, wide(&host).as_ptr(), 443, 0))?;
        let req = handle(WinHttpOpenRequest(
            conn.0,
            null(),
            wide(&path).as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        let disable =
            WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION | WINHTTP_DISABLE_REDIRECTS;
        if WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_DISABLE_FEATURE,
            (&disable as *const u32).cast(),
            4,
        ) == 0
            || WinHttpSendRequest(req.0, null(), 0, null(), 0, 0, 0) == 0
            || WinHttpReceiveResponse(req.0, null_mut()) == 0
        {
            return Err(ERR);
        }
        let mut code = 0u32;
        let mut len = 4;
        if WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut code as *mut u32).cast(),
            &mut len,
            null_mut(),
        ) == 0
        {
            return Err(ERR);
        }
        match code {
            200 => (),
            429 => return Err("rate"),
            403 => return Err("blocked"),
            404 => return Err("missing"),
            _ => return Err(ERR),
        }
        let mut buf = [0u8; 16384];
        let mut out = Vec::new();
        let start = std::time::Instant::now();
        loop {
            let mut n = 0;
            if WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut n) == 0
                || start.elapsed().as_secs() > 15
            {
                return Err(ERR);
            }
            if n == 0 {
                break;
            }
            out.extend_from_slice(&buf[..n as usize]);
            if out.len() > if image { 6000000 } else { 2500000 } {
                return Err("limit");
            }
        }
        if image {
            if !(out.starts_with(&[255, 216, 255])
                || out.starts_with(b"\x89PNG\r\n\x1a\n")
                || out.starts_with(b"RIFF") && out.get(8..12) == Some(b"WEBP"))
            {
                return Err(ERR);
            }
            Ok(STANDARD.encode(out))
        } else {
            String::from_utf8(out).map_err(|_| ERR)
        }
    }
}
#[test]
fn public_only() {
    assert!(target("https://www.mgeko.cc/manga/river/", false).is_ok());
    for url in [
        "https://localhost/manga/test",
        "https://user@www.mgeko.cc/manga/river",
        "https://uploads.mangadex.org:8080/covers/a",
        "https://cdn.ikiru.app/a.jpg?token=1",
    ] {
        assert!(target(url, false).is_err() && target(url, true).is_err())
    }
}
