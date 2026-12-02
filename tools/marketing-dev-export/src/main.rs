use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::io::{self, Read};
use std::process::ExitCode;

const SOURCE: &str = "ceo-development-fixture";
const MAX_BYTES: usize = 16_384;
const MAX_COUNT: u64 = 1_000_000_000;
const MIN_VISITORS: u64 = 100;
const HEADER: &str = "seg\tvisitors\tcta\tsignup";

fn canonical(seg: &str) -> Option<&'static str> {
    match seg {
        "sidebiz" => Some("employee"),
        "owner" => Some("growth"),
        "seller" => Some("seller"),
        "newbie" => Some("newbie"),
        "audit" => Some("audit"),
        _ => None,
    }
}

fn count(input: &str) -> Result<u64, &'static str> {
    if input.is_empty() || !input.bytes().all(|b| b.is_ascii_digit()) {
        return Err("count must contain ASCII digits only");
    }
    match input.parse::<u64>() {
        Ok(n) if n <= MAX_COUNT => Ok(n),
        _ => Err("count out of range"),
    }
}

fn export(input: &str, project: &str) -> Result<String, &'static str> {
    if project != SOURCE { return Err("only the pinned CEO Development fixture is accepted"); }
    if input.len() > MAX_BYTES { return Err("input exceeds byte limit"); }
    let mut lines = input.lines();
    if lines.next() != Some(HEADER) { return Err("unexpected TSV header"); }
    let mut rows = BTreeMap::new();
    for line in lines {
        let mut fields = line.split('\t');
        let seg = canonical(fields.next().ok_or("missing segment")?).ok_or("unsupported segment")?;
        let visitors = count(fields.next().ok_or("missing visitors")?)?;
        let cta = count(fields.next().ok_or("missing cta")?)?;
        let signup = count(fields.next().ok_or("missing signup")?)?;
        if fields.next().is_some() { return Err("unknown TSV field"); }
        if cta > visitors || signup > visitors { return Err("counts exceed cohort size"); }
        if rows.insert(seg, (visitors, cta, signup)).is_some() { return Err("duplicate segment"); }
    }
    // All strings in this serializer are program literals or canonical enum values.
    // No raw input string is ever written to JSON or stderr.
    let mut out = format!(
        "{{\"schemaVersion\":1,\"mode\":\"synthetic-development\",\"source\":{{\"project\":\"{SOURCE}\",\"dataClass\":\"aggregate-funnel-fixture\"}},\"rules\":{{\"minimumVisitors\":{MIN_VISITORS},\"evidenceStatus\":\"hypothesis\"}},\"segments\":["
    );
    for (i, (code, (visitors, cta, signup))) in rows.into_iter().enumerate() {
        if i > 0 { out.push(','); }
        if visitors < MIN_VISITORS {
            write!(out, "{{\"marketingCode\":\"{code}\",\"visitors\":null,\"cta\":null,\"signup\":null,\"signupRate\":null,\"suppressed\":true}}").expect("String write");
        } else {
            let rate = signup as f64 / visitors as f64;
            write!(out, "{{\"marketingCode\":\"{code}\",\"visitors\":{visitors},\"cta\":{cta},\"signup\":{signup},\"signupRate\":{rate:.10},\"suppressed\":false}}").expect("String write");
        }
    }
    out.push_str("]}\n");
    Ok(out)
}

fn run() -> Result<String, &'static str> {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(std::ffi::OsStr::new("--synthetic")) {
        return Err("usage: ceo-marketing-dev-export --synthetic <CEO development fixture identifier>");
    }
    let project = args.next().ok_or("missing fixture identifier")?;
    if project != std::ffi::OsStr::new(SOURCE) || args.next().is_some() {
        return Err("invalid Development fixture or extra arguments");
    }
    let mut data = Vec::new();
    io::stdin().lock().take((MAX_BYTES + 1) as u64)
        .read_to_end(&mut data).map_err(|_| "unable to read input")?;
    if data.len() > MAX_BYTES { return Err("input exceeds byte limit"); }
    let input = std::str::from_utf8(&data).map_err(|_| "input must be UTF-8")?;
    export(input, SOURCE)
}

fn main() -> ExitCode {
    match run() {
        Ok(json) => { print!("{json}"); ExitCode::SUCCESS }
        Err(reason) => { eprintln!("export refused: {reason}"); ExitCode::FAILURE }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn rows(body: &str) -> String { format!("{HEADER}\n{body}") }

    #[test] fn aliases_and_threshold() {
        let json = export(&rows("owner\t100\t20\t3\nsidebiz\t99\t3\t1"), SOURCE).unwrap();
        assert!(json.contains("\"marketingCode\":\"growth\",\"visitors\":100,\"cta\":20,\"signup\":3,\"signupRate\":0.0300000000"));
        assert!(json.contains("\"marketingCode\":\"employee\",\"visitors\":null,\"cta\":null,\"signup\":null,\"signupRate\":null"));
    }
    #[test] fn empty_export_is_explicit() {
        assert!(export(HEADER, SOURCE).unwrap().ends_with("\"segments\":[]}\n"));
    }
    #[test] fn rejects_non_development_refs() {
        assert!(export(HEADER, "production").is_err());
    }
    #[test] fn rejects_person_level_headers_and_extra_fields() {
        assert!(export("seg\tvisitors\tcta\tsignup\tuser_id\n", SOURCE).is_err());
        assert!(export(&rows("seller\t120\t1\t1\textra"), SOURCE).is_err());
    }
    #[test] fn rejects_default_and_business_type_segments() {
        for seg in ["default", "food", "palm", "graduate"] {
            assert!(export(&rows(&format!("{seg}\t100\t1\t1")), SOURCE).is_err());
        }
    }
    #[test] fn rejects_bad_counts_and_duplicate_segments() {
        for body in ["seller\t-1\t1\t1", "seller\t20\t21\t0", "seller\t20\t0\t21",
                     "seller\t1000000001\t1\t1", "seller\t100\t1\t1\nseller\t100\t1\t1"] {
            assert!(export(&rows(body), SOURCE).is_err());
        }
    }
    #[test] fn respects_size_limit() {
        assert!(export(&"x".repeat(MAX_BYTES + 1), SOURCE).is_err());
    }
}
