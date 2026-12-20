//! Parseur NetCDF pur Rust (`CDF\x01`/`CDF\x02` NetCDF-3 classic et `\x89HDF` HDF5/NetCDF-4
//! non compressé à stockage contigu) sans aucune dépendance C externe.

use std::collections::BTreeMap;

/// Variable extraite d'un fichier NetCDF.
#[derive(Debug, Clone)]
pub struct NetcdfVariable {
    pub name: String,
    pub dims: Vec<usize>,
    pub values: Vec<f64>,
    pub fill_count: usize,
    pub units: Option<String>,
}

/// Résultat d'inspection d'un fichier NetCDF (classic ou HDF5/NetCDF-4).
#[derive(Debug, Clone)]
pub struct NetcdfDataset {
    pub format_variant: &'static str,
    pub variables: BTreeMap<String, NetcdfVariable>,
    pub global_attrs: BTreeMap<String, String>,
}

/// Parse un buffer binaire NetCDF-3 classic (`CDF\x01`/`CDF\x02`) ou NetCDF-4/HDF5 (`\x89HDF`).
pub fn parse_netcdf_bytes(bytes: &[u8]) -> Result<NetcdfDataset, String> {
    if bytes.starts_with(b"\x89HDF\r\n\x1a\n") {
        parse_hdf5_netcdf4(bytes)
    } else if bytes.starts_with(b"CDF\x01") || bytes.starts_with(b"CDF\x02") {
        parse_netcdf3_classic(bytes)
    } else {
        Err("En-tête NetCDF invalide (ni NetCDF-3 CDF\\x01/\\x02 ni NetCDF-4 HDF5)".to_string())
    }
}

fn read_u16_le(b: &[u8], off: usize) -> Result<u16, String> {
    b.get(off..off + 2)
        .and_then(|s| s.try_into().ok())
        .map(u16::from_le_bytes)
        .ok_or_else(|| "Fin de fichier HDF5 inattendue (u16)".to_string())
}

fn read_u32_le(b: &[u8], off: usize) -> Result<u32, String> {
    b.get(off..off + 4)
        .and_then(|s| s.try_into().ok())
        .map(u32::from_le_bytes)
        .ok_or_else(|| "Fin de fichier HDF5 inattendue (u32)".to_string())
}

fn read_u64_le(b: &[u8], off: usize) -> Result<u64, String> {
    b.get(off..off + 8)
        .and_then(|s| s.try_into().ok())
        .map(u64::from_le_bytes)
        .ok_or_else(|| "Fin de fichier HDF5 inattendue (u64)".to_string())
}

fn read_uint_le(b: &[u8], off: usize, len: usize) -> Result<u64, String> {
    if len == 0 || len > 8 || off + len > b.len() {
        return Err("Taille d'entier HDF5 invalide ou hors limites".to_string());
    }
    let mut buf = [0u8; 8];
    buf[..len].copy_from_slice(&b[off..off + len]);
    Ok(u64::from_le_bytes(buf))
}

#[derive(Debug, Clone)]
enum AttrVal {
    Float(f64),
    Int(i64),
    Str(String),
}

struct OhdrMessage<'a> {
    msg_type: u8,
    payload: &'a [u8],
}

fn parse_ohdr_messages(b: &[u8], off: usize, size_off: usize, size_len: usize) -> Result<Vec<OhdrMessage<'_>>, String> {
    if b.get(off..off + 4) != Some(b"OHDR") {
        return Err(format!("OHDR manquant à l'offset {off}"));
    }
    let ver = *b.get(off + 4).ok_or("OHDR tronqué")?;
    if ver != 2 {
        return Err(format!("Version OHDR non supportée : {ver}"));
    }
    let flags = *b.get(off + 5).ok_or("OHDR flags manquants")?;
    let mut pos = off + 6;
    if (flags & 0x20) != 0 {
        pos += 16; // timestamps
    }
    if (flags & 0x10) != 0 {
        pos += 4; // phase change counts
    }
    let sz_bytes = 1usize << (flags & 0x03);
    let chunk0_sz = read_uint_le(b, pos, sz_bytes)? as usize;
    pos += sz_bytes;
    let end = pos.saturating_add(chunk0_sz).min(b.len());
    let attr_order = (flags & 0x04) != 0;

    let mut msgs = Vec::new();
    let mut regions = vec![(pos, end)];
    while let Some((mut p, limit)) = regions.pop() {
        while p + 4 <= limit {
            let mtype = b[p];
            let msz = read_u16_le(b, p + 1)? as usize;
            p += 4;
            if attr_order {
                p += 2;
            }
            if p + msz > limit {
                break;
            }
            let payload = &b[p..p + msz];
            p += msz;
            if mtype == 0x10 && payload.len() >= size_off + size_len {
                let coff = read_uint_le(payload, 0, size_off)? as usize;
                let clen = read_uint_le(payload, size_off, size_len)? as usize;
                if b.get(coff..coff + 4) == Some(b"OCHK") && coff + clen <= b.len() {
                    regions.push((coff + 4, coff + clen));
                }
            } else if mtype != 0x00 {
                msgs.push(OhdrMessage {
                    msg_type: mtype,
                    payload,
                });
            }
        }
    }
    Ok(msgs)
}

fn parse_link_msg(payload: &[u8], size_off: usize) -> Result<(String, Option<usize>), String> {
    if payload.len() < 2 {
        return Err("Message lien HDF5 tronqué".to_string());
    }
    let lf = payload[1];
    let mut pos = 2usize;
    if (lf & 0x04) != 0 {
        pos += 8; // creation order present (bit 2)
    }
    let ltype = if (lf & 0x08) != 0 {
        let lt = *payload.get(pos).ok_or("Type lien manquant")?;
        pos += 1;
        lt
    } else {
        0
    };
    if (lf & 0x10) != 0 {
        pos += 1; // charset
    }
    let nsz_bytes = 1usize << (lf & 0x03);
    let nlen = read_uint_le(payload, pos, nsz_bytes)? as usize;
    pos += nsz_bytes;
    let name_bytes = payload
        .get(pos..pos + nlen)
        .ok_or("Nom de lien HDF5 tronqué")?;
    let name = String::from_utf8_lossy(name_bytes).into_owned();
    pos += nlen;

    let addr = if ltype == 0 && pos + size_off <= payload.len() {
        let a = read_uint_le(payload, pos, size_off)? as usize;
        Some(a)
    } else {
        None
    };
    Ok((name, addr))
}

fn read_gcol_vlen_string(b: &[u8], raw_val: &[u8]) -> Option<String> {
    if raw_val.len() != 16 {
        return None;
    }
    let seq_len = read_u32_le(raw_val, 0).ok()? as usize;
    let heap_addr = read_u64_le(raw_val, 4).ok()? as usize;
    let obj_idx = read_u32_le(raw_val, 12).ok()? as u16;
    if heap_addr + 16 > b.len() || b.get(heap_addr..heap_addr + 4) != Some(b"GCOL") {
        return None;
    }
    let coll_sz = read_u64_le(b, heap_addr + 8).ok()? as usize;
    let limit = heap_addr.saturating_add(coll_sz).min(b.len());
    let mut p = heap_addr + 16;
    while p + 16 <= limit {
        let idx = read_u16_le(b, p).ok()?;
        if idx == 0 {
            break;
        }
        let obj_sz = read_u64_le(b, p + 8).ok()? as usize;
        let data_start = p + 16;
        let data_end = data_start.saturating_add(obj_sz);
        if data_end > limit {
            break;
        }
        if idx == obj_idx {
            let take_len = seq_len.min(obj_sz);
            let s = String::from_utf8_lossy(&b[data_start..data_start + take_len])
                .trim_end_matches('\0')
                .to_string();
            return Some(s);
        }
        p = data_start + ((obj_sz + 7) & !7);
    }
    None
}

fn parse_attr_payload(b: &[u8], payload: &[u8]) -> Option<(String, AttrVal)> {
    if payload.len() < 8 {
        return None;
    }
    let ver = payload[0];
    let nsz = read_u16_le(payload, 2).ok()? as usize;
    let dt_sz = read_u16_le(payload, 4).ok()? as usize;
    let ds_sz = read_u16_le(payload, 6).ok()? as usize;
    let mut p = if ver >= 3 { 9 } else { 8 };
    if p + nsz > payload.len() {
        return None;
    }
    let name_raw = &payload[p..p + nsz];
    let name = String::from_utf8_lossy(name_raw)
        .trim_end_matches('\0')
        .to_string();
    p += nsz;
    if ver < 3 {
        p += (8 - (nsz % 8)) % 8;
    }
    let dt = payload.get(p..p + dt_sz)?;
    p += dt_sz;
    if ver < 3 {
        p += (8 - (dt_sz % 8)) % 8;
    }
    p += ds_sz;
    if ver < 3 {
        p += (8 - (ds_sz % 8)) % 8;
    }
    let val = payload.get(p..)?;
    if dt.len() < 8 {
        return None;
    }
    let dt_cls = dt[0] & 0x0f;
    let dt_len = read_u32_le(dt, 4).ok()? as usize;
    let parsed = match (dt_cls, dt_len) {
        (3, _) => AttrVal::Str(
            String::from_utf8_lossy(val)
                .trim_end_matches('\0')
                .to_string(),
        ),
        (9, 16) => AttrVal::Str(read_gcol_vlen_string(b, val)?),
        (1, 8) if val.len() >= 8 => {
            let v = f64::from_le_bytes(val[..8].try_into().ok()?);
            AttrVal::Float(v)
        }
        (1, 4) if val.len() >= 4 => {
            let v = f32::from_le_bytes(val[..4].try_into().ok()?) as f64;
            AttrVal::Float(v)
        }
        (0, 2) if val.len() >= 2 => {
            let v = i16::from_le_bytes(val[..2].try_into().ok()?) as i64;
            AttrVal::Int(v)
        }
        (0, 4) if val.len() >= 4 => {
            let v = i32::from_le_bytes(val[..4].try_into().ok()?) as i64;
            AttrVal::Int(v)
        }
        (0, 8) if val.len() >= 8 => {
            let v = i64::from_le_bytes(val[..8].try_into().ok()?);
            AttrVal::Int(v)
        }
        _ => return None,
    };
    Some((name, parsed))
}

fn collect_fhdb_attrs(
    b: &[u8],
    fhdb_off: usize,
    blk_off_bytes: usize,
    has_checksum: bool,
    blk_sz: usize,
    out: &mut BTreeMap<String, AttrVal>,
) {
    if b.get(fhdb_off..fhdb_off + 4) != Some(b"FHDB") {
        return;
    }
    let start = fhdb_off + 4 + 1 + 8 + blk_off_bytes + if has_checksum { 4 } else { 0 };
    if start + 8 > b.len() {
        return;
    }
    let mut p = start;
    let limit = fhdb_off.saturating_add(blk_sz).min(b.len());
    while p + 12 <= limit {
        let ver = b[p];
        if ver == 0 || ver > 3 {
            break;
        }
        let Ok(nsz) = read_u16_le(b, p + 2).map(|v| v as usize) else {
            break;
        };
        let Ok(dt_sz) = read_u16_le(b, p + 4).map(|v| v as usize) else {
            break;
        };
        let Ok(ds_sz) = read_u16_le(b, p + 6).map(|v| v as usize) else {
            break;
        };
        if nsz == 0 || nsz > 256 || dt_sz > 256 || ds_sz > 256 {
            break;
        }
        let hdr_sz = if ver >= 3 { 9 } else { 8 };
        let pad_n = if ver < 3 { (8 - (nsz % 8)) % 8 } else { 0 };
        let pad_dt = if ver < 3 { (8 - (dt_sz % 8)) % 8 } else { 0 };
        let pad_ds = if ver < 3 { (8 - (ds_sz % 8)) % 8 } else { 0 };
        let val_start = hdr_sz + nsz + pad_n + dt_sz + pad_dt + ds_sz + pad_ds;
        if p + val_start > limit {
            break;
        }
        let dt_off = p + hdr_sz + nsz + pad_n;
        let ds_off = dt_off + dt_sz + pad_dt;
        let dt_cls = b[dt_off] & 0x0f;
        let dt_len = read_u32_le(b, dt_off + 4).unwrap_or(0) as usize;
        let ds_ver = b[ds_off];
        let rank = b[ds_off + 1] as usize;
        let mut n_elems = 1usize;
        let dim_off = if ds_ver == 1 { ds_off + 8 } else { ds_off + 4 };
        for r in 0..rank {
            if dim_off + (r + 1) * 8 <= b.len() {
                let d = read_u64_le(b, dim_off + r * 8).unwrap_or(1) as usize;
                n_elems = n_elems.saturating_mul(d);
            }
        }
        let val_bytes = dt_len.saturating_mul(n_elems.max(1));
        let total_rec = val_start + val_bytes;
        if p + total_rec > limit || val_bytes == 0 || dt_cls == 0xff {
            break;
        }
        if let Some((name, val)) = parse_attr_payload(b, &b[p..p + total_rec]) {
            out.insert(name, val);
        }
        p += total_rec;
    }
}

fn collect_frhp_attrs(b: &[u8], fh_addr: usize, out: &mut BTreeMap<String, AttrVal>) {
    if b.get(fh_addr..fh_addr + 4) != Some(b"FRHP") || fh_addr + 142 > b.len() {
        return;
    }
    let flags = b[fh_addr + 9];
    let has_checksum = (flags & 0x02) != 0;
    let table_width = read_u16_le(b, fh_addr + 110).unwrap_or(4).max(1) as usize;
    let blk_sz = read_u64_le(b, fh_addr + 112)
        .unwrap_or(4096)
        .clamp(1024, 65536) as usize;
    let max_heap_bits = read_u16_le(b, fh_addr + 128).unwrap_or(40) as usize;
    let blk_off_bytes = max_heap_bits.div_ceil(8).max(1);
    let root_blk = read_u64_le(b, fh_addr + 132).unwrap_or(u64::MAX) as usize;
    let cur_rows = read_u16_le(b, fh_addr + 140).unwrap_or(1).max(1) as usize;
    if root_blk >= b.len() {
        return;
    }
    if b.get(root_blk..root_blk + 4) == Some(b"FHDB") {
        collect_fhdb_attrs(b, root_blk, blk_off_bytes, has_checksum, blk_sz, out);
    } else if b.get(root_blk..root_blk + 4) == Some(b"FHIB") {
        let entries_start = root_blk + 4 + 1 + 8 + blk_off_bytes;
        let max_children = cur_rows.saturating_mul(table_width).min(256);
        for i in 0..max_children {
            let e_off = entries_start + i * 8;
            if e_off + 8 > b.len() {
                break;
            }
            let child = read_u64_le(b, e_off).unwrap_or(u64::MAX) as usize;
            if child < b.len() && b.get(child..child + 4) == Some(b"FHDB") {
                collect_fhdb_attrs(b, child, blk_off_bytes, has_checksum, blk_sz, out);
            }
        }
    }
}

fn parse_hdf5_netcdf4(b: &[u8]) -> Result<NetcdfDataset, String> {
    if b.len() < 96 {
        return Err("Fichier HDF5 tronqué".to_string());
    }
    let sb_ver = b[8];
    if sb_ver != 0 {
        return Err(format!("Superblock HDF5 v{sb_ver} non supporté"));
    }
    let size_off = b[13] as usize;
    let size_len = b[14] as usize;
    if size_off != 8 || size_len != 8 {
        return Err(format!(
            "Tailles d'offsets/longueurs HDF5 non supportées ({size_off}, {size_len})"
        ));
    }
    let root_hdr = read_u64_le(b, 64)? as usize;
    let root_msgs = parse_ohdr_messages(b, root_hdr, size_off, size_len)?;

    let mut global_raw = BTreeMap::new();
    let mut links: Vec<(String, usize)> = Vec::new();
    for msg in &root_msgs {
        match msg.msg_type {
            0x06 => {
                if let Ok((name, Some(addr))) = parse_link_msg(msg.payload, size_off) {
                    links.push((name, addr));
                }
            }
            0x0c => {
                if let Some((k, v)) = parse_attr_payload(b, msg.payload) {
                    global_raw.insert(k, v);
                }
            }
            0x15 if msg.payload.len() >= 18 => {
                let af = msg.payload[1];
                let p = 2 + if (af & 0x01) != 0 { 2 } else { 0 };
                if let Ok(fh_addr) = read_u64_le(msg.payload, p) {
                    collect_frhp_attrs(b, fh_addr as usize, &mut global_raw);
                }
            }
            _ => {}
        }
    }

    let mut global_attrs = BTreeMap::new();
    for (k, v) in global_raw {
        let s = match v {
            AttrVal::Str(s) => s,
            AttrVal::Float(f) => f.to_string(),
            AttrVal::Int(i) => i.to_string(),
        };
        global_attrs.insert(k, s);
    }

    let mut variables = BTreeMap::new();
    for (var_name, addr) in links {
        let Ok(d_msgs) = parse_ohdr_messages(b, addr, size_off, size_len) else {
            continue;
        };
        let mut dims: Vec<usize> = Vec::new();
        let mut dt_cls = 255u8;
        let mut dt_len = 0usize;
        let mut data_off = 0usize;
        let mut data_sz = 0usize;
        let mut raw_fill: Option<&[u8]> = None;
        let mut fill_raw_i64: Option<i64> = None;
        let mut fill_raw_f64: Option<f64> = None;
        let mut attrs = BTreeMap::new();

        for msg in &d_msgs {
            match msg.msg_type {
                0x01 if msg.payload.len() >= 4 => {
                    let ver = msg.payload[0];
                    let rank = msg.payload[1] as usize;
                    let d_start = if ver == 1 { 8 } else { 4 };
                    dims.clear();
                    for r in 0..rank {
                        if d_start + (r + 1) * 8 <= msg.payload.len() {
                            dims.push(read_u64_le(msg.payload, d_start + r * 8)? as usize);
                        }
                    }
                }
                0x03 if msg.payload.len() >= 8 => {
                    dt_cls = msg.payload[0] & 0x0f;
                    dt_len = read_u32_le(msg.payload, 4)? as usize;
                }
                0x05 if msg.payload.len() >= 8 => {
                    let ver = msg.payload[0];
                    let has_val = if ver <= 2 {
                        msg.payload.get(3).copied().unwrap_or(0) == 1
                    } else {
                        (msg.payload.get(1).copied().unwrap_or(0) & 0x10) != 0
                    };
                    if has_val {
                        let sz = read_u32_le(msg.payload, 4)? as usize;
                        raw_fill = msg.payload.get(8..8 + sz);
                    }
                }
                0x08 if msg.payload.len() >= 18 => {
                    let lcls = msg.payload[1];
                    if lcls == 1 {
                        data_off = read_u64_le(msg.payload, 2)? as usize;
                        data_sz = read_u64_le(msg.payload, 10)? as usize;
                    } else if lcls == 2 {
                        return Err(format!(
                            "Variable NetCDF-4 '{var_name}' stockée en chunks (chunked HDF5 non supporté sans décompression)"
                        ));
                    }
                }
                0x0c => {
                    if let Some((k, v)) = parse_attr_payload(b, msg.payload) {
                        attrs.insert(k, v);
                    }
                }
                0x15 if msg.payload.len() >= 18 => {
                    let af = msg.payload[1];
                    let p = 2 + if (af & 0x01) != 0 { 2 } else { 0 };
                    if let Ok(fh_addr) = read_u64_le(msg.payload, p) {
                        collect_frhp_attrs(b, fh_addr as usize, &mut attrs);
                    }
                }
                _ => {}
            }
        }

        if let Some(fv) = raw_fill {
            match (dt_cls, fv.len()) {
                (0, 2) => fill_raw_i64 = Some(i16::from_le_bytes(fv.try_into().unwrap()) as i64),
                (0, 4) => fill_raw_i64 = Some(i32::from_le_bytes(fv.try_into().unwrap()) as i64),
                (1, 4) => fill_raw_f64 = Some(f32::from_le_bytes(fv.try_into().unwrap()) as f64),
                (1, 8) => fill_raw_f64 = Some(f64::from_le_bytes(fv.try_into().unwrap())),
                _ => {}
            }
        }

        if data_off == 0 || data_sz == 0 || data_off + data_sz > b.len() {
            continue;
        }
        let scale_factor = match attrs.get("scale_factor") {
            Some(AttrVal::Float(v)) if v.is_finite() => *v,
            Some(AttrVal::Int(v)) => *v as f64,
            _ => 1.0,
        };
        let add_offset = match attrs.get("add_offset") {
            Some(AttrVal::Float(v)) if v.is_finite() => *v,
            Some(AttrVal::Int(v)) => *v as f64,
            _ => 0.0,
        };
        if let Some(AttrVal::Int(v)) = attrs.get("_FillValue").or_else(|| attrs.get("missing_value")) {
            fill_raw_i64 = Some(*v);
        }
        if let Some(AttrVal::Float(v)) = attrs.get("_FillValue").or_else(|| attrs.get("missing_value")) {
            fill_raw_f64 = Some(*v);
        }
        let units = match attrs.get("units") {
            Some(AttrVal::Str(s)) => Some(s.clone()),
            _ => None,
        };

        let raw = &b[data_off..data_off + data_sz];
        let total = if dt_len > 0 { data_sz / dt_len } else { 0 };
        let mut values = Vec::with_capacity(total);
        let mut fill_count = 0usize;

        match (dt_cls, dt_len) {
            (0, 2) => {
                for ch in raw.chunks_exact(2) {
                    let iv = i16::from_le_bytes([ch[0], ch[1]]) as i64;
                    if fill_raw_i64 == Some(iv) {
                        fill_count += 1;
                        values.push(f64::NAN);
                    } else {
                        values.push((iv as f64) * scale_factor + add_offset);
                    }
                }
            }
            (0, 4) => {
                for ch in raw.chunks_exact(4) {
                    let iv = i32::from_le_bytes([ch[0], ch[1], ch[2], ch[3]]) as i64;
                    if fill_raw_i64 == Some(iv) {
                        fill_count += 1;
                        values.push(f64::NAN);
                    } else {
                        values.push((iv as f64) * scale_factor + add_offset);
                    }
                }
            }
            (1, 4) => {
                for ch in raw.chunks_exact(4) {
                    let fv = f32::from_le_bytes([ch[0], ch[1], ch[2], ch[3]]) as f64;
                    if !fv.is_finite() || fill_raw_f64.is_some_and(|f| (fv - f).abs() <= 1e-6 * f.abs().max(1.0)) {
                        fill_count += 1;
                        values.push(f64::NAN);
                    } else {
                        values.push(fv * scale_factor + add_offset);
                    }
                }
            }
            (1, 8) => {
                for ch in raw.chunks_exact(8) {
                    let fv = f64::from_le_bytes(ch.try_into().unwrap());
                    if !fv.is_finite() || fill_raw_f64.is_some_and(|f| (fv - f).abs() <= 1e-12 * f.abs().max(1.0)) {
                        fill_count += 1;
                        values.push(f64::NAN);
                    } else {
                        values.push(fv * scale_factor + add_offset);
                    }
                }
            }
            _ => continue,
        }

        variables.insert(
            var_name.clone(),
            NetcdfVariable {
                name: var_name,
                dims,
                values,
                fill_count,
                units,
            },
        );
    }

    if variables.is_empty() {
        return Err("Aucune variable lisible extraite du fichier NetCDF-4/HDF5".to_string());
    }

    Ok(NetcdfDataset {
        format_variant: "netcdf4-hdf5",
        variables,
        global_attrs,
    })
}

fn read_u32_be(b: &[u8], off: &mut usize) -> Result<u32, String> {
    let s = b
        .get(*off..*off + 4)
        .ok_or_else(|| "Fin de fichier NetCDF-3 inattendue (u32)".to_string())?;
    *off += 4;
    Ok(u32::from_be_bytes([s[0], s[1], s[2], s[3]]))
}

fn read_u64_be(b: &[u8], off: &mut usize) -> Result<u64, String> {
    let s = b
        .get(*off..*off + 8)
        .ok_or_else(|| "Fin de fichier NetCDF-3 inattendue (u64)".to_string())?;
    *off += 8;
    Ok(u64::from_be_bytes(s.try_into().unwrap()))
}

fn read_nc3_string(b: &[u8], off: &mut usize) -> Result<String, String> {
    let len = read_u32_be(b, off)? as usize;
    let pad = (4 - (len % 4)) % 4;
    let raw = b
        .get(*off..*off + len)
        .ok_or_else(|| "Chaîne NetCDF-3 tronquée".to_string())?;
    *off += len + pad;
    Ok(String::from_utf8_lossy(raw).into_owned())
}

fn nc3_type_size(nc_type: u32) -> Result<usize, String> {
    match nc_type {
        1 | 2 => Ok(1), // BYTE / CHAR
        3 => Ok(2),     // SHORT
        4 | 5 => Ok(4), // INT / FLOAT
        6 => Ok(8),     // DOUBLE
        _ => Err(format!("Type NetCDF-3 inconnu : {nc_type}")),
    }
}

fn skip_nc3_attrs(b: &[u8], off: &mut usize) -> Result<BTreeMap<String, AttrVal>, String> {
    let tag = read_u32_be(b, off)?;
    let mut map = BTreeMap::new();
    if tag == 0 {
        let _zero = read_u32_be(b, off)?;
        return Ok(map);
    }
    if tag != 12 {
        return Err(format!("Tag att_list NetCDF-3 invalide : {tag}"));
    }
    let count = read_u32_be(b, off)? as usize;
    for _ in 0..count {
        let name = read_nc3_string(b, off)?;
        let nc_type = read_u32_be(b, off)?;
        let nelems = read_u32_be(b, off)? as usize;
        let tsz = nc3_type_size(nc_type)?;
        let byte_len = nelems * tsz;
        let pad = (4 - (byte_len % 4)) % 4;
        let raw = b
            .get(*off..*off + byte_len)
            .ok_or_else(|| "Valeur attribut NetCDF-3 tronquée".to_string())?;
        *off += byte_len + pad;
        match (nc_type, nelems) {
            (2, _) => {
                map.insert(
                    name,
                    AttrVal::Str(String::from_utf8_lossy(raw).trim_end_matches('\0').to_string()),
                );
            }
            (3, 1) => {
                map.insert(name, AttrVal::Int(i16::from_be_bytes([raw[0], raw[1]]) as i64));
            }
            (4, 1) => {
                map.insert(
                    name,
                    AttrVal::Int(i32::from_be_bytes([raw[0], raw[1], raw[2], raw[3]]) as i64),
                );
            }
            (5, 1) => {
                map.insert(
                    name,
                    AttrVal::Float(f32::from_be_bytes([raw[0], raw[1], raw[2], raw[3]]) as f64),
                );
            }
            (6, 1) => {
                map.insert(name, AttrVal::Float(f64::from_be_bytes(raw[..8].try_into().unwrap())));
            }
            _ => {}
        }
    }
    Ok(map)
}

fn parse_netcdf3_classic(b: &[u8]) -> Result<NetcdfDataset, String> {
    let is_64 = b.get(3) == Some(&2);
    let mut off = 4usize;
    let numrecs = read_u32_be(b, &mut off)? as usize;

    // dim_list
    let dim_tag = read_u32_be(b, &mut off)?;
    let mut dim_sizes = Vec::new();
    if dim_tag == 0 {
        let _ = read_u32_be(b, &mut off)?;
    } else if dim_tag == 10 {
        let ndims = read_u32_be(b, &mut off)? as usize;
        for _ in 0..ndims {
            let _name = read_nc3_string(b, &mut off)?;
            let sz = read_u32_be(b, &mut off)? as usize;
            dim_sizes.push(if sz == 0 { numrecs.max(1) } else { sz });
        }
    } else {
        return Err("Section dim_list NetCDF-3 invalide".to_string());
    }

    let g_attrs_raw = skip_nc3_attrs(b, &mut off)?;
    let mut global_attrs = BTreeMap::new();
    for (k, v) in g_attrs_raw {
        let s = match v {
            AttrVal::Str(s) => s,
            AttrVal::Float(f) => f.to_string(),
            AttrVal::Int(i) => i.to_string(),
        };
        global_attrs.insert(k, s);
    }

    // var_list
    let var_tag = read_u32_be(b, &mut off)?;
    let mut variables = BTreeMap::new();
    if var_tag == 11 {
        let nvars = read_u32_be(b, &mut off)? as usize;
        for _ in 0..nvars {
            let name = read_nc3_string(b, &mut off)?;
            let ndims = read_u32_be(b, &mut off)? as usize;
            let mut dims = Vec::with_capacity(ndims);
            let mut count = 1usize;
            for _ in 0..ndims {
                let d_id = read_u32_be(b, &mut off)? as usize;
                let d_sz = *dim_sizes.get(d_id).ok_or("Index dimension NetCDF-3 invalide")?;
                dims.push(d_sz);
                count = count.saturating_mul(d_sz);
            }
            let v_attrs = skip_nc3_attrs(b, &mut off)?;
            let nc_type = read_u32_be(b, &mut off)?;
            let _vsize = read_u32_be(b, &mut off)?;
            let begin = if is_64 {
                read_u64_be(b, &mut off)? as usize
            } else {
                read_u32_be(b, &mut off)? as usize
            };

            let tsz = nc3_type_size(nc_type)?;
            let byte_len = count * tsz;
            let Some(raw) = b.get(begin..begin + byte_len) else {
                continue;
            };
            let fill_val = match v_attrs.get("_FillValue") {
                Some(AttrVal::Float(f)) => Some(*f),
                Some(AttrVal::Int(i)) => Some(*i as f64),
                _ => None,
            };
            let mut values = Vec::with_capacity(count);
            let mut fill_count = 0usize;
            match nc_type {
                3 => {
                    for ch in raw.chunks_exact(2) {
                        let v = i16::from_be_bytes([ch[0], ch[1]]) as f64;
                        if fill_val == Some(v) {
                            fill_count += 1;
                            values.push(f64::NAN);
                        } else {
                            values.push(v);
                        }
                    }
                }
                4 => {
                    for ch in raw.chunks_exact(4) {
                        let v = i32::from_be_bytes([ch[0], ch[1], ch[2], ch[3]]) as f64;
                        if fill_val == Some(v) {
                            fill_count += 1;
                            values.push(f64::NAN);
                        } else {
                            values.push(v);
                        }
                    }
                }
                5 => {
                    for ch in raw.chunks_exact(4) {
                        let v = f32::from_be_bytes([ch[0], ch[1], ch[2], ch[3]]) as f64;
                        if !v.is_finite() || fill_val.is_some_and(|f| (v - f).abs() <= 1e-6 * f.abs().max(1.0)) {
                            fill_count += 1;
                            values.push(f64::NAN);
                        } else {
                            values.push(v);
                        }
                    }
                }
                6 => {
                    for ch in raw.chunks_exact(8) {
                        let v = f64::from_be_bytes(ch.try_into().unwrap());
                        if !v.is_finite() || fill_val.is_some_and(|f| (v - f).abs() <= 1e-12 * f.abs().max(1.0)) {
                            fill_count += 1;
                            values.push(f64::NAN);
                        } else {
                            values.push(v);
                        }
                    }
                }
                _ => continue,
            }
            let units = match v_attrs.get("units") {
                Some(AttrVal::Str(s)) => Some(s.clone()),
                _ => None,
            };
            variables.insert(
                name.clone(),
                NetcdfVariable {
                    name,
                    dims,
                    values,
                    fill_count,
                    units,
                },
            );
        }
    }

    Ok(NetcdfDataset {
        format_variant: "netcdf3-classic",
        variables,
        global_attrs,
    })
}
