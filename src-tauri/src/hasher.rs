use std::fs::{File, OpenOptions};
use std::hash::Hasher as _;
use std::io::{self, Read};
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use blake2::{Blake2b512, Blake2s256};
use blake3::Hasher as Blake3Hasher;
use crc::{CRC_8_SMBUS, CRC_16_ARC, CRC_24_OPENPGP, Crc, Table};
use crc32fast::Hasher as Crc32Hasher;
use digest::Digest;
use md4::Md4;
use md5::Md5;
use ripemd::Ripemd160;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Sha224, Sha256, Sha384, Sha512};
use sha3::{Sha3_256, Sha3_512};
use twox_hash::{XxHash3_64, XxHash3_128, XxHash32};

const CRC8: Crc<u8, Table<16>> = Crc::<u8, Table<16>>::new(&CRC_8_SMBUS);
const CRC16: Crc<u16, Table<16>> = Crc::<u16, Table<16>>::new(&CRC_16_ARC);
const CRC24: Crc<u32, Table<16>> = Crc::<u32, Table<16>>::new(&CRC_24_OPENPGP);

const CHUNK_SIZE: usize = 2 * 1024 * 1024;
const MIN_SEQUENTIAL_BUFFER_SIZE: usize = 4 * 1024;
const SUB_CHUNK_SIZE: usize = 64 * 1024;
const PARALLEL_THRESHOLD: u64 = 4 * 1024 * 1024;
const SINGLE_PIPELINE_THRESHOLD: u64 = 8 * 1024 * 1024;
const FAST_PARALLEL_THRESHOLD: u64 = 16 * 1024 * 1024;
const CHANNEL_DEPTH: usize = 2;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(50);

fn encode_hex(bytes: &[u8]) -> String {
    const HEX_CHARS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        out.push(HEX_CHARS[(byte >> 4) as usize] as char);
        out.push(HEX_CHARS[(byte & 0x0f) as usize] as char);
    }
    out
}

fn compute_percentage(bytes_processed: u64, total_bytes: u64) -> f64 {
    if total_bytes == 0 {
        return 100.0;
    }
    ((bytes_processed as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0)
}

fn read_chunk(
    file: &mut File,
    buf: &mut [u8],
    cancel_flag: &AtomicBool,
) -> io::Result<Option<usize>> {
    let mut filled = 0;
    while filled < buf.len() {
        if cancel_flag.load(Ordering::Relaxed) {
            return Ok(None);
        }
        match file.read(&mut buf[filled..]) {
            Ok(0) => break,
            Ok(n) => filled += n,
            Err(err) if err.kind() == io::ErrorKind::Interrupted => continue,
            Err(err) => return Err(err),
        }
    }
    Ok(Some(filled))
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HashOptions {
    #[serde(default)]
    pub md4: bool,
    #[serde(default)]
    pub md5: bool,
    #[serde(default)]
    pub sha1: bool,
    #[serde(default)]
    pub sha224: bool,
    #[serde(default)]
    pub sha256: bool,
    #[serde(default)]
    pub sha384: bool,
    #[serde(default)]
    pub sha512: bool,
    #[serde(default)]
    pub sha3256: bool,
    #[serde(default)]
    pub sha3512: bool,
    #[serde(default)]
    pub ripemd160: bool,
    #[serde(default)]
    pub blake2b512: bool,
    #[serde(default)]
    pub blake2s256: bool,
    #[serde(default)]
    pub blake3: bool,
    #[serde(default)]
    pub crc1: bool,
    #[serde(default)]
    pub crc8: bool,
    #[serde(default)]
    pub crc16: bool,
    #[serde(default)]
    pub crc24: bool,
    #[serde(default)]
    pub crc32: bool,
    #[serde(default)]
    pub xxh32: bool,
    #[serde(default)]
    pub xxh364: bool,
    #[serde(default)]
    pub xxh3128: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HashResult {
    #[serde(rename = "type")]
    pub hash_type: String,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HashProgress {
    pub bytes_processed: u64,
    pub total_bytes: u64,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum HashOutcome {
    #[serde(rename_all = "camelCase")]
    Completed {
        hashes: Vec<HashResult>,
        total_bytes: u64,
        elapsed_ms: f64,
    },
    Cancelled,
}

enum SingleHasher {
    Md4(Md4),
    Md5(Md5),
    Sha1(Sha1),
    Sha224(Sha224),
    Sha256(Sha256),
    Sha384(Sha384),
    Sha512(Sha512),
    Sha3_256(Box<Sha3_256>),
    Sha3_512(Box<Sha3_512>),
    Ripemd160(Ripemd160),
    Blake2b512(Box<Blake2b512>),
    Blake2s256(Box<Blake2s256>),
    Blake3(Box<Blake3Hasher>),
    Crc1(u8),
    Crc8(crc::Digest<'static, u8, Table<16>>),
    Crc16(crc::Digest<'static, u16, Table<16>>),
    Crc24(crc::Digest<'static, u32, Table<16>>),
    Crc32(Crc32Hasher),
    Xxh32(XxHash32),
    Xxh3_64(Box<XxHash3_64>),
    Xxh3_128(Box<XxHash3_128>),
}

impl SingleHasher {
    fn relative_cost(&self) -> u32 {
        match self {
            Self::Sha3_512(_) => 6,
            Self::Ripemd160(_) => 5,
            Self::Sha3_256(_) => 4,
            Self::Sha224(_) | Self::Sha256(_) => 3,
            Self::Sha384(_)
            | Self::Sha512(_)
            | Self::Sha1(_)
            | Self::Md5(_)
            | Self::Blake2s256(_) => 2,
            Self::Md4(_)
            | Self::Blake2b512(_)
            | Self::Blake3(_)
            | Self::Crc1(_)
            | Self::Crc8(_)
            | Self::Crc16(_)
            | Self::Crc24(_)
            | Self::Crc32(_)
            | Self::Xxh32(_)
            | Self::Xxh3_64(_)
            | Self::Xxh3_128(_) => 1,
        }
    }

    fn update(&mut self, data: &[u8]) {
        match self {
            Self::Md4(h) => h.update(data),
            Self::Md5(h) => h.update(data),
            Self::Sha1(h) => h.update(data),
            Self::Sha224(h) => h.update(data),
            Self::Sha256(h) => h.update(data),
            Self::Sha384(h) => h.update(data),
            Self::Sha512(h) => h.update(data),
            Self::Sha3_256(h) => h.update(data),
            Self::Sha3_512(h) => h.update(data),
            Self::Ripemd160(h) => h.update(data),
            Self::Blake2b512(h) => h.update(data),
            Self::Blake2s256(h) => h.update(data),
            Self::Blake3(h) => {
                h.update(data);
            }
            Self::Crc1(acc) => {
                *acc = data.iter().fold(*acc, |sum, &b| sum.wrapping_add(b));
            }
            Self::Crc8(h) => h.update(data),
            Self::Crc16(h) => h.update(data),
            Self::Crc24(h) => h.update(data),
            Self::Crc32(h) => h.update(data),
            Self::Xxh32(h) => h.write(data),
            Self::Xxh3_64(h) => h.write(data),
            Self::Xxh3_128(h) => h.write(data),
        }
    }

    fn finalize(self) -> HashResult {
        match self {
            Self::Md4(h) => HashResult {
                hash_type: "MD4".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Md5(h) => HashResult {
                hash_type: "MD5".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha1(h) => HashResult {
                hash_type: "SHA-1".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha224(h) => HashResult {
                hash_type: "SHA-224".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha256(h) => HashResult {
                hash_type: "SHA-256".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha384(h) => HashResult {
                hash_type: "SHA-384".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha512(h) => HashResult {
                hash_type: "SHA-512".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha3_256(h) => HashResult {
                hash_type: "SHA3-256".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Sha3_512(h) => HashResult {
                hash_type: "SHA3-512".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Ripemd160(h) => HashResult {
                hash_type: "RIPEMD-160".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Blake2b512(h) => HashResult {
                hash_type: "BLAKE2b-512".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Blake2s256(h) => HashResult {
                hash_type: "BLAKE2s-256".into(),
                hash: encode_hex(&h.finalize()),
            },
            Self::Blake3(h) => HashResult {
                hash_type: "BLAKE3".into(),
                hash: encode_hex(h.finalize().as_bytes()),
            },
            Self::Crc1(val) => HashResult {
                hash_type: "CRC1".into(),
                hash: format!("{val:02x}"),
            },
            Self::Crc8(h) => HashResult {
                hash_type: "CRC8".into(),
                hash: format!("{:02x}", h.finalize()),
            },
            Self::Crc16(h) => HashResult {
                hash_type: "CRC16".into(),
                hash: format!("{:04x}", h.finalize()),
            },
            Self::Crc24(h) => HashResult {
                hash_type: "CRC24".into(),
                hash: format!("{:06x}", h.finalize()),
            },
            Self::Crc32(h) => HashResult {
                hash_type: "CRC32".into(),
                hash: format!("{:08x}", h.finalize()),
            },
            Self::Xxh32(h) => HashResult {
                hash_type: "XXH32".into(),
                hash: format!("{:08x}", h.finish_32()),
            },
            Self::Xxh3_64(h) => HashResult {
                hash_type: "XXH3-64".into(),
                hash: format!("{:016x}", h.finish()),
            },
            Self::Xxh3_128(h) => HashResult {
                hash_type: "XXH3-128".into(),
                hash: format!("{:032x}", h.finish_128()),
            },
        }
    }
}

fn build_hashers(options: &HashOptions) -> Vec<SingleHasher> {
    let mut hashers = Vec::with_capacity(21);
    if options.sha224 {
        hashers.push(SingleHasher::Sha224(Sha224::new()));
    }
    if options.sha256 {
        hashers.push(SingleHasher::Sha256(Sha256::new()));
    }
    if options.sha384 {
        hashers.push(SingleHasher::Sha384(Sha384::new()));
    }
    if options.sha512 {
        hashers.push(SingleHasher::Sha512(Sha512::new()));
    }
    if options.sha3256 {
        hashers.push(SingleHasher::Sha3_256(Box::new(Sha3_256::new())));
    }
    if options.sha3512 {
        hashers.push(SingleHasher::Sha3_512(Box::new(Sha3_512::new())));
    }
    if options.blake2b512 {
        hashers.push(SingleHasher::Blake2b512(Box::new(Blake2b512::new())));
    }
    if options.blake2s256 {
        hashers.push(SingleHasher::Blake2s256(Box::new(Blake2s256::new())));
    }
    if options.blake3 {
        hashers.push(SingleHasher::Blake3(Box::new(Blake3Hasher::new())));
    }
    if options.md4 {
        hashers.push(SingleHasher::Md4(Md4::new()));
    }
    if options.md5 {
        hashers.push(SingleHasher::Md5(Md5::new()));
    }
    if options.sha1 {
        hashers.push(SingleHasher::Sha1(Sha1::new()));
    }
    if options.ripemd160 {
        hashers.push(SingleHasher::Ripemd160(Ripemd160::new()));
    }
    if options.crc1 {
        hashers.push(SingleHasher::Crc1(0));
    }
    if options.crc8 {
        hashers.push(SingleHasher::Crc8(CRC8.digest()));
    }
    if options.crc16 {
        hashers.push(SingleHasher::Crc16(CRC16.digest()));
    }
    if options.crc24 {
        hashers.push(SingleHasher::Crc24(CRC24.digest()));
    }
    if options.crc32 {
        hashers.push(SingleHasher::Crc32(Crc32Hasher::new()));
    }
    if options.xxh32 {
        hashers.push(SingleHasher::Xxh32(XxHash32::with_seed(0)));
    }
    if options.xxh364 {
        hashers.push(SingleHasher::Xxh3_64(Box::new(XxHash3_64::new())));
    }
    if options.xxh3128 {
        hashers.push(SingleHasher::Xxh3_128(Box::new(XxHash3_128::new())));
    }
    hashers
}

fn update_hashers_chunked(
    hashers: &mut [SingleHasher],
    data: &[u8],
    cancel_flag: &AtomicBool,
) -> bool {
    for sub in data.chunks(SUB_CHUNK_SIZE) {
        if cancel_flag.load(Ordering::Relaxed) {
            return false;
        }
        for hasher in hashers.iter_mut() {
            hasher.update(sub);
        }
    }
    true
}

fn update_indexed_bucket(
    bucket: &mut [(usize, SingleHasher)],
    data: &[u8],
    cancel_flag: &AtomicBool,
    abort_flag: &AtomicBool,
) -> bool {
    for sub in data.chunks(SUB_CHUNK_SIZE) {
        if cancel_flag.load(Ordering::Relaxed) || abort_flag.load(Ordering::Relaxed) {
            return false;
        }
        for (_, hasher) in bucket.iter_mut() {
            hasher.update(sub);
        }
    }
    true
}

type IndexedHashResults = Vec<(usize, HashResult)>;
type WorkerHandle<'scope> = thread::ScopedJoinHandle<'scope, Option<IndexedHashResults>>;

fn finalize_indexed_bucket(bucket: Vec<(usize, SingleHasher)>) -> IndexedHashResults {
    bucket
        .into_iter()
        .map(|(index, hasher)| (index, hasher.finalize()))
        .collect()
}

fn collect_worker_results(
    handles: Vec<WorkerHandle<'_>>,
    total_hashers: usize,
    abort_flag: &AtomicBool,
) -> Result<(Vec<Option<HashResult>>, bool), String> {
    let mut indexed_hashes: Vec<Option<HashResult>> = vec![None; total_hashers];
    let mut cancelled = false;
    for handle in handles {
        match handle.join() {
            Ok(Some(results)) => {
                for (index, result) in results {
                    indexed_hashes[index] = Some(result);
                }
            }
            Ok(None) => cancelled = true,
            Err(_) => {
                abort_flag.store(true, Ordering::Relaxed);
                return Err("Hash worker thread panicked".to_string());
            }
        }
    }
    Ok((indexed_hashes, cancelled))
}

fn partition_hashers(
    hashers: Vec<SingleHasher>,
    worker_count: usize,
) -> Vec<Vec<(usize, SingleHasher)>> {
    let mut indexed: Vec<(usize, SingleHasher)> = hashers.into_iter().enumerate().collect();
    indexed.sort_by(|(idx_a, a), (idx_b, b)| {
        b.relative_cost()
            .cmp(&a.relative_cost())
            .then_with(|| idx_a.cmp(idx_b))
    });

    let mut buckets: Vec<Vec<(usize, SingleHasher)>> =
        (0..worker_count).map(|_| Vec::new()).collect();
    let mut bucket_loads = vec![0u32; worker_count];
    for (index, hasher) in indexed {
        let target = bucket_loads
            .iter()
            .enumerate()
            .min_by_key(|&(_, load)| load)
            .map(|(idx, _)| idx)
            .unwrap_or(0);
        bucket_loads[target] += hasher.relative_cost();
        buckets[target].push((index, hasher));
    }
    buckets
}

fn available_workers() -> usize {
    thread::available_parallelism()
        .map(std::num::NonZeroUsize::get)
        .unwrap_or(4)
}

fn meets_parallel_size_threshold(total_bytes: u64, hasher_count: usize, total_cost: u32) -> bool {
    if hasher_count == 0 {
        return false;
    }
    if hasher_count == 1 {
        return total_bytes >= SINGLE_PIPELINE_THRESHOLD;
    }
    if total_cost <= 2 {
        return total_bytes >= FAST_PARALLEL_THRESHOLD;
    }
    total_bytes >= PARALLEL_THRESHOLD
}

pub fn hash_bytes_cancellable(
    data: &[u8],
    options: &HashOptions,
    cancel_flag: &AtomicBool,
) -> Result<Option<Vec<HashResult>>, String> {
    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(None);
    }

    let mut hashers = build_hashers(options);
    if hashers.is_empty() {
        return Ok(Some(Vec::new()));
    }

    let total_cost: u32 = hashers.iter().map(SingleHasher::relative_cost).sum();

    if hashers.len() > 1
        && meets_parallel_size_threshold(data.len() as u64, hashers.len(), total_cost)
    {
        let available_workers = available_workers();
        if available_workers > 1 {
            let total_hashers = hashers.len();
            let worker_count = available_workers.min(total_hashers).max(1);
            let buckets = partition_hashers(hashers, worker_count);

            let worker_aborted = AtomicBool::new(false);

            return thread::scope(|scope| {
                let mut handles = Vec::with_capacity(worker_count);
                for mut bucket in buckets {
                    let worker_aborted_ref = &worker_aborted;
                    handles.push(scope.spawn(move || {
                        if !update_indexed_bucket(
                            &mut bucket,
                            data,
                            cancel_flag,
                            worker_aborted_ref,
                        ) {
                            return None;
                        }
                        if cancel_flag.load(Ordering::Relaxed)
                            || worker_aborted_ref.load(Ordering::Relaxed)
                        {
                            return None;
                        }
                        Some(finalize_indexed_bucket(bucket))
                    }));
                }

                let (indexed_hashes, cancelled) =
                    collect_worker_results(handles, total_hashers, &worker_aborted)?;
                if cancelled || cancel_flag.load(Ordering::Relaxed) {
                    return Ok(None);
                }
                Ok(Some(indexed_hashes.into_iter().flatten().collect()))
            });
        }
    }

    if !update_hashers_chunked(&mut hashers, data, cancel_flag) {
        return Ok(None);
    }
    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(None);
    }
    Ok(Some(
        hashers.into_iter().map(SingleHasher::finalize).collect(),
    ))
}

#[cfg(test)]
fn hash_bytes(data: &[u8], options: &HashOptions) -> Vec<HashResult> {
    let never_cancel = AtomicBool::new(false);
    hash_bytes_cancellable(data, options, &never_cancel)
        .unwrap()
        .unwrap_or_default()
}

type FileHashBatch = Option<(Vec<HashResult>, u64)>;

fn hash_file_sequential<F>(
    file: &mut File,
    mut hashers: Vec<SingleHasher>,
    total_bytes: u64,
    cancel_flag: &AtomicBool,
    scratch_buffer: Option<&mut Vec<u8>>,
    on_progress: &mut F,
) -> Result<FileHashBatch, String>
where
    F: FnMut(HashProgress),
{
    let buffer_len = usize::try_from(total_bytes)
        .unwrap_or(CHUNK_SIZE)
        .clamp(MIN_SEQUENTIAL_BUFFER_SIZE, CHUNK_SIZE);
    let mut owned_buffer = Vec::new();
    let buffer: &mut [u8] = match scratch_buffer {
        Some(reusable) => {
            if reusable.len() < buffer_len {
                reusable.resize(buffer_len, 0);
            }
            &mut reusable[..buffer_len]
        }
        None => {
            owned_buffer.resize(buffer_len, 0);
            &mut owned_buffer[..buffer_len]
        }
    };
    let mut bytes_processed: u64 = 0;
    let mut last_emit = Instant::now();

    loop {
        if cancel_flag.load(Ordering::Relaxed) {
            return Ok(None);
        }

        let Some(bytes_read) = read_chunk(file, buffer, cancel_flag)
            .map_err(|err| format!("Failed to read file: {err}"))?
        else {
            return Ok(None);
        };
        if bytes_read == 0 {
            break;
        }

        let chunk = &buffer[..bytes_read];
        if !update_hashers_chunked(&mut hashers, chunk, cancel_flag) {
            return Ok(None);
        }

        bytes_processed = bytes_processed.saturating_add(bytes_read as u64);

        if last_emit.elapsed() >= PROGRESS_INTERVAL {
            let effective_total = total_bytes.max(bytes_processed);
            let percentage = compute_percentage(bytes_processed, effective_total).min(99.9);
            on_progress(HashProgress {
                bytes_processed,
                total_bytes: effective_total,
                percentage,
            });
            last_emit = Instant::now();
        }
    }

    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(None);
    }

    on_progress(HashProgress {
        bytes_processed,
        total_bytes: bytes_processed,
        percentage: 100.0,
    });

    Ok(Some((
        hashers.into_iter().map(SingleHasher::finalize).collect(),
        bytes_processed,
    )))
}

fn hash_file_parallel<F>(
    file: &mut File,
    hashers: Vec<SingleHasher>,
    total_bytes: u64,
    available_workers: usize,
    cancel_flag: &AtomicBool,
    on_progress: &mut F,
) -> Result<FileHashBatch, String>
where
    F: FnMut(HashProgress),
{
    let total_hashers = hashers.len();
    let worker_count = available_workers.min(total_hashers).max(1);
    let buckets = partition_hashers(hashers, worker_count);

    let read_aborted = AtomicBool::new(false);
    let completed_bytes = AtomicU64::new(0);
    let (recycle_tx, recycle_rx) = mpsc::sync_channel::<Vec<u8>>(CHANNEL_DEPTH + 2);

    thread::scope(|scope| {
        let mut senders = Vec::with_capacity(worker_count);
        let mut handles = Vec::with_capacity(worker_count);

        for mut bucket in buckets {
            let (tx, rx) = mpsc::sync_channel::<(Arc<Vec<u8>>, usize)>(CHANNEL_DEPTH);
            let read_aborted_ref = &read_aborted;
            let completed_bytes_ref = &completed_bytes;
            let worker_recycle_tx = recycle_tx.clone();
            senders.push(tx);
            handles.push(scope.spawn(move || {
                while let Ok((chunk, len)) = rx.recv() {
                    let data = &chunk[..len];
                    if !update_indexed_bucket(&mut bucket, data, cancel_flag, read_aborted_ref) {
                        return None;
                    }
                    if let Some(buf) = Arc::into_inner(chunk) {
                        completed_bytes_ref.fetch_add(len as u64, Ordering::Relaxed);
                        let _ = worker_recycle_tx.try_send(buf);
                    }
                }
                if cancel_flag.load(Ordering::Relaxed) || read_aborted_ref.load(Ordering::Relaxed) {
                    return None;
                }
                Some(finalize_indexed_bucket(bucket))
            }));
        }

        drop(recycle_tx);

        let mut bytes_read_total: u64 = 0;
        let mut last_reported_bytes: u64 = 0;
        let mut last_emit = Instant::now();
        let mut read_error: Option<String> = None;
        let mut cancelled = false;

        let mut maybe_emit_progress = |current_read_total: u64, force_check: bool| {
            if !force_check && last_emit.elapsed() < PROGRESS_INTERVAL {
                return;
            }
            let done = completed_bytes.load(Ordering::Relaxed);
            if done > last_reported_bytes {
                let effective_total = total_bytes.max(current_read_total).max(done);
                on_progress(HashProgress {
                    bytes_processed: done,
                    total_bytes: effective_total,
                    percentage: compute_percentage(done, effective_total).min(99.9),
                });
                last_reported_bytes = done;
                last_emit = Instant::now();
            }
        };

        loop {
            if cancel_flag.load(Ordering::Relaxed) {
                cancelled = true;
                break;
            }

            let mut buffer = recycle_rx
                .try_recv()
                .unwrap_or_else(|_| vec![0u8; CHUNK_SIZE]);
            match read_chunk(file, &mut buffer, cancel_flag) {
                Ok(None) => {
                    cancelled = true;
                    break;
                }
                Ok(Some(0)) => break,
                Ok(Some(bytes_read)) => {
                    let chunk = Arc::new(buffer);

                    if let Some((last_tx, rest_txs)) = senders.split_last() {
                        for tx in rest_txs {
                            if tx.send((Arc::clone(&chunk), bytes_read)).is_err() {
                                read_aborted.store(true, Ordering::Relaxed);
                                cancelled = true;
                                break;
                            }
                        }
                        if !cancelled && last_tx.send((chunk, bytes_read)).is_err() {
                            read_aborted.store(true, Ordering::Relaxed);
                            cancelled = true;
                        }
                    }

                    if cancelled {
                        break;
                    }

                    bytes_read_total = bytes_read_total.saturating_add(bytes_read as u64);
                    maybe_emit_progress(bytes_read_total, false);
                }
                Err(err) => {
                    read_aborted.store(true, Ordering::Relaxed);
                    read_error = Some(format!("Failed to read file: {err}"));
                    break;
                }
            }
        }

        drop(senders);

        if read_error.is_none() && !cancelled {
            loop {
                if cancel_flag.load(Ordering::Relaxed) {
                    cancelled = true;
                    break;
                }
                match recycle_rx.recv_timeout(PROGRESS_INTERVAL) {
                    Ok(_buf) => maybe_emit_progress(bytes_read_total, false),
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        maybe_emit_progress(bytes_read_total, true);
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
        }

        let (indexed_hashes, worker_cancelled) =
            collect_worker_results(handles, total_hashers, &read_aborted)?;
        cancelled |= worker_cancelled;

        if let Some(err) = read_error {
            return Err(err);
        }

        if cancelled || cancel_flag.load(Ordering::Relaxed) {
            return Ok(None);
        }

        let hashes: Vec<HashResult> = indexed_hashes.into_iter().flatten().collect();

        on_progress(HashProgress {
            bytes_processed: bytes_read_total,
            total_bytes: bytes_read_total,
            percentage: 100.0,
        });

        Ok(Some((hashes, bytes_read_total)))
    })
}

fn open_file_sequential(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_FLAG_SEQUENTIAL_SCAN: u32 = 0x0800_0000;
        OpenOptions::new()
            .read(true)
            .custom_flags(FILE_FLAG_SEQUENTIAL_SCAN)
            .open(path)
    }

    #[cfg(not(windows))]
    {
        let file = OpenOptions::new().read(true).open(path)?;

        #[cfg(target_os = "linux")]
        {
            use std::os::fd::AsRawFd;
            // SAFETY: `file.as_raw_fd()` is a valid open file descriptor; advisory hint only.
            unsafe {
                libc::posix_fadvise(file.as_raw_fd(), 0, 0, libc::POSIX_FADV_SEQUENTIAL);
            }
        }

        #[cfg(target_os = "macos")]
        {
            use std::os::fd::AsRawFd;
            // SAFETY: `file.as_raw_fd()` is a valid open file descriptor; advisory hint only.
            unsafe {
                libc::fcntl(file.as_raw_fd(), libc::F_RDAHEAD, 1);
            }
        }

        Ok(file)
    }
}

fn validate_regular_file_metadata(metadata: &std::fs::Metadata) -> Result<(), String> {
    if metadata.is_dir() {
        return Err("Selected path is a directory, not a file".to_string());
    }
    if !metadata.is_file() {
        return Err("Selected path is not a regular file".to_string());
    }
    Ok(())
}

pub fn hash_file_with_progress<F>(
    path: &Path,
    options: &HashOptions,
    cancel_flag: &AtomicBool,
    on_progress: F,
) -> Result<HashOutcome, String>
where
    F: FnMut(HashProgress),
{
    hash_file_with_progress_buffered(path, options, cancel_flag, None, on_progress)
}

pub fn hash_file_with_progress_buffered<F>(
    path: &Path,
    options: &HashOptions,
    cancel_flag: &AtomicBool,
    scratch_buffer: Option<&mut Vec<u8>>,
    mut on_progress: F,
) -> Result<HashOutcome, String>
where
    F: FnMut(HashProgress),
{
    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(HashOutcome::Cancelled);
    }

    let pre_metadata =
        std::fs::metadata(path).map_err(|err| format!("Failed to open file: {err}"))?;
    validate_regular_file_metadata(&pre_metadata)?;

    let mut file =
        open_file_sequential(path).map_err(|err| format!("Failed to open file: {err}"))?;
    let metadata = file
        .metadata()
        .map_err(|err| format!("Failed to read file metadata: {err}"))?;
    validate_regular_file_metadata(&metadata)?;
    let total_bytes = metadata.len();

    let hashers = build_hashers(options);
    if hashers.is_empty() {
        return Ok(HashOutcome::Completed {
            hashes: Vec::new(),
            total_bytes,
            elapsed_ms: 0.0,
        });
    }

    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(HashOutcome::Cancelled);
    }

    let started_at = Instant::now();

    on_progress(HashProgress {
        bytes_processed: 0,
        total_bytes,
        percentage: compute_percentage(0, total_bytes),
    });

    let total_cost: u32 = hashers.iter().map(SingleHasher::relative_cost).sum();
    let parallel_workers = meets_parallel_size_threshold(total_bytes, hashers.len(), total_cost)
        .then(available_workers)
        .filter(|&workers| workers > 1);

    let batch = if let Some(available_workers) = parallel_workers {
        hash_file_parallel(
            &mut file,
            hashers,
            total_bytes,
            available_workers,
            cancel_flag,
            &mut on_progress,
        )?
    } else {
        hash_file_sequential(
            &mut file,
            hashers,
            total_bytes,
            cancel_flag,
            scratch_buffer,
            &mut on_progress,
        )?
    };

    match batch {
        Some((hashes, final_total)) => Ok(HashOutcome::Completed {
            hashes,
            total_bytes: final_total,
            elapsed_ms: started_at.elapsed().as_secs_f64() * 1000.0,
        }),
        None => Ok(HashOutcome::Cancelled),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::path::PathBuf;
    use std::sync::atomic::AtomicU64;

    static TEST_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempTestFile(PathBuf);

    impl TempTestFile {
        fn create(label: &str, contents: &[u8]) -> Self {
            let id = TEST_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "deadhash_test_{label}_{}_{id}.tmp",
                std::process::id()
            ));
            let mut file = File::create(&path).unwrap();
            file.write_all(contents).unwrap();
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempTestFile {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    fn all_options() -> HashOptions {
        HashOptions {
            md4: true,
            md5: true,
            sha1: true,
            sha224: true,
            sha256: true,
            sha384: true,
            sha512: true,
            sha3256: true,
            sha3512: true,
            ripemd160: true,
            blake2b512: true,
            blake2s256: true,
            blake3: true,
            crc1: true,
            crc8: true,
            crc16: true,
            crc24: true,
            crc32: true,
            xxh32: true,
            xxh364: true,
            xxh3128: true,
        }
    }

    #[test]
    fn hashes_hello_correctly() {
        let results = hash_bytes(b"hello", &all_options());
        let order: Vec<&str> = results.iter().map(|r| r.hash_type.as_str()).collect();
        assert_eq!(
            order,
            vec![
                "SHA-224",
                "SHA-256",
                "SHA-384",
                "SHA-512",
                "SHA3-256",
                "SHA3-512",
                "BLAKE2b-512",
                "BLAKE2s-256",
                "BLAKE3",
                "MD4",
                "MD5",
                "SHA-1",
                "RIPEMD-160",
                "CRC1",
                "CRC8",
                "CRC16",
                "CRC24",
                "CRC32",
                "XXH32",
                "XXH3-64",
                "XXH3-128",
            ]
        );
        let find = |kind: &str| {
            results
                .iter()
                .find(|r| r.hash_type == kind)
                .map(|r| r.hash.as_str())
                .unwrap()
        };

        assert_eq!(find("MD4"), "866437cb7a794bce2b727acc0362ee27");
        assert_eq!(find("MD5"), "5d41402abc4b2a76b9719d911017c592");
        assert_eq!(find("SHA-1"), "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d");
        assert_eq!(
            find("SHA-224"),
            "ea09ae9cc6768c50fcee903ed054556e5bfc8347907f12598aa24193"
        );
        assert_eq!(
            find("SHA-256"),
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
        assert_eq!(
            find("SHA-384"),
            "59e1748777448c69de6b800d7a33bbfb9ff1b463e44354c3553bcdb9c666fa90125a3c79f90397bdf5f6a13de828684f"
        );
        assert_eq!(
            find("SHA-512"),
            "9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043"
        );
        assert_eq!(
            find("SHA3-256"),
            "3338be694f50c5f338814986cdf0686453a888b84f424d792af4b9202398f392"
        );
        assert_eq!(
            find("SHA3-512"),
            "75d527c368f2efe848ecf6b073a36767800805e9eef2b1857d5f984f036eb6df891d75f72d9b154518c1cd58835286d1da9a38deba3de98b5a53e5ed78a84976"
        );
        assert_eq!(
            find("RIPEMD-160"),
            "108f07b8382412612c048d07d13f814118445acd"
        );
        assert_eq!(
            find("BLAKE2b-512"),
            "e4cfa39a3d37be31c59609e807970799caa68a19bfaa15135f165085e01d41a65ba1e1b146aeb6bd0092b49eac214c103ccfa3a365954bbbe52f74a2b3620c94"
        );
        assert_eq!(
            find("BLAKE2s-256"),
            "19213bacc58dee6dbde3ceb9a47cbb330b3d86f8cca8997eb00be456f140ca25"
        );
        assert_eq!(
            find("BLAKE3"),
            "ea8f163db38682925e4491c5e58d4bb3506ef8c14eb78a86e908c5624a67200f"
        );
        assert_eq!(find("CRC1"), "14");
        assert_eq!(find("CRC8"), "92");
        assert_eq!(find("CRC16"), "34d2");
        assert_eq!(find("CRC24"), "47f58a");
        assert_eq!(find("CRC32"), "3610a686");
        assert_eq!(find("XXH32"), "fb0077f9");
        assert_eq!(find("XXH3-64"), "9555e8555c62dcfd");
        assert_eq!(find("XXH3-128"), "b5e9c1ad071b3e7fc779cfaa5e523818");
    }

    #[test]
    fn hashes_123456789_crc_vectors() {
        let opts = HashOptions {
            crc1: true,
            crc8: true,
            crc16: true,
            crc24: true,
            crc32: true,
            ..Default::default()
        };
        let results = hash_bytes(b"123456789", &opts);
        let find = |kind: &str| {
            results
                .iter()
                .find(|r| r.hash_type == kind)
                .map(|r| r.hash.as_str())
                .unwrap()
        };

        assert_eq!(find("CRC8"), "f4");
        assert_eq!(find("CRC16"), "bb3d");
        assert_eq!(find("CRC24"), "21cf02");
        assert_eq!(find("CRC32"), "cbf43926");
    }

    #[test]
    fn hashes_file_streaming_with_progress() {
        let temp = TempTestFile::create("vector", b"hello");

        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let outcome =
            hash_file_with_progress(temp.path(), &all_options(), &cancel, |p| updates.push(p))
                .unwrap();

        match outcome {
            HashOutcome::Completed {
                hashes,
                total_bytes,
                elapsed_ms,
            } => {
                assert_eq!(hashes, hash_bytes(b"hello", &all_options()));
                assert_eq!(total_bytes, 5);
                assert!(elapsed_ms >= 0.0 && elapsed_ms.is_finite());
            }
            HashOutcome::Cancelled => panic!("expected completed outcome"),
        }
        assert!(updates.len() >= 2);
        assert_eq!(updates.first().unwrap().bytes_processed, 0);
        assert_eq!(updates.last().unwrap().bytes_processed, 5);
        assert_eq!(updates.last().unwrap().total_bytes, 5);
        assert!((updates.last().unwrap().percentage - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn hashes_large_file_parallel_matches_single_pass() {
        let payload: Vec<u8> = (0..(5 * 1024 * 1024)).map(|i| (i % 251) as u8).collect();
        let temp = TempTestFile::create("parallel", &payload);

        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let outcome =
            hash_file_with_progress(temp.path(), &all_options(), &cancel, |p| updates.push(p))
                .unwrap();

        match outcome {
            HashOutcome::Completed {
                hashes,
                total_bytes,
                elapsed_ms,
            } => {
                assert_eq!(hashes, hash_bytes(&payload, &all_options()));
                assert_eq!(total_bytes, payload.len() as u64);
                assert!(elapsed_ms >= 0.0 && elapsed_ms.is_finite());
            }
            HashOutcome::Cancelled => panic!("expected completed outcome"),
        }
        assert_eq!(
            updates.last().unwrap().bytes_processed,
            payload.len() as u64
        );
        assert!((updates.last().unwrap().percentage - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn hashes_empty_file_without_nan() {
        let temp = TempTestFile::create("empty", b"");

        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let outcome =
            hash_file_with_progress(temp.path(), &all_options(), &cancel, |p| updates.push(p))
                .unwrap();

        let empty_hashes = hash_bytes(b"", &all_options());
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "SHA3-256")
                .map(|r| r.hash.as_str()),
            Some("a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a")
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "SHA3-512")
                .map(|r| r.hash.as_str()),
            Some(
                "a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26"
            )
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "BLAKE2b-512")
                .map(|r| r.hash.as_str()),
            Some(
                "786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce"
            )
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "BLAKE2s-256")
                .map(|r| r.hash.as_str()),
            Some("69217a3079908094e11121d042354a7c1f55b6482ca1a51e1b250dfd1ed0eef9")
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "BLAKE3")
                .map(|r| r.hash.as_str()),
            Some("af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262")
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "XXH32")
                .map(|r| r.hash.as_str()),
            Some("02cc5d05")
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "XXH3-64")
                .map(|r| r.hash.as_str()),
            Some("2d06800538d394c2")
        );
        assert_eq!(
            empty_hashes
                .iter()
                .find(|r| r.hash_type == "XXH3-128")
                .map(|r| r.hash.as_str()),
            Some("99aa06d3014798d86001c324468d497f")
        );
        match outcome {
            HashOutcome::Completed {
                hashes,
                total_bytes,
                elapsed_ms,
            } => {
                assert_eq!(hashes, empty_hashes);
                assert_eq!(total_bytes, 0);
                assert!(elapsed_ms >= 0.0 && elapsed_ms.is_finite());
            }
            HashOutcome::Cancelled => panic!("expected completed outcome"),
        }
        for update in &updates {
            assert!(!update.percentage.is_nan());
            assert!((update.percentage - 100.0).abs() < f64::EPSILON);
        }
    }

    #[test]
    fn serializes_completed_outcome_with_camel_case_stats() {
        let outcome = HashOutcome::Completed {
            hashes: Vec::new(),
            total_bytes: 1024,
            elapsed_ms: 12.5,
        };
        let value = serde_json::to_value(&outcome).unwrap();
        assert_eq!(value["status"], "completed");
        assert_eq!(value["totalBytes"], 1024);
        assert_eq!(value["elapsedMs"], 12.5);
    }

    #[test]
    fn cancels_file_hashing_cleanly() {
        let temp = TempTestFile::create("cancel", &vec![0u8; 512 * 1024]);

        let cancel = AtomicBool::new(true);
        let outcome =
            hash_file_with_progress(temp.path(), &all_options(), &cancel, |_| {}).unwrap();

        assert_eq!(outcome, HashOutcome::Cancelled);
    }

    #[test]
    fn cancels_large_file_parallel_cleanly() {
        let payload = vec![0xab_u8; 16 * 1024 * 1024];
        let temp = TempTestFile::create("cancel_parallel", &payload);

        let cancel = AtomicBool::new(false);
        let mut saw_mid_progress = false;
        let outcome = hash_file_with_progress(temp.path(), &all_options(), &cancel, |progress| {
            if progress.bytes_processed > 0 && progress.bytes_processed < progress.total_bytes {
                saw_mid_progress = true;
                cancel.store(true, Ordering::Relaxed);
            }
        })
        .unwrap();

        assert!(
            saw_mid_progress,
            "expected mid-stream progress before cancellation"
        );
        assert_eq!(outcome, HashOutcome::Cancelled);
    }

    #[test]
    fn zero_pads_crc_outputs_to_fixed_hex_widths() {
        let opts = HashOptions {
            crc1: true,
            crc8: true,
            crc16: true,
            crc24: true,
            crc32: true,
            ..Default::default()
        };
        let empty = hash_bytes(b"", &opts);
        fn find<'a>(results: &'a [HashResult], kind: &str) -> &'a str {
            results
                .iter()
                .find(|r| r.hash_type == kind)
                .map(|r| r.hash.as_str())
                .unwrap()
        }

        assert_eq!(find(&empty, "CRC1"), "00");
        assert_eq!(find(&empty, "CRC8"), "00");
        assert_eq!(find(&empty, "CRC16"), "0000");
        assert_eq!(find(&empty, "CRC24"), "b704ce");
        assert_eq!(find(&empty, "CRC32"), "00000000");

        let single_zero = hash_bytes(&[0x05], &opts);
        assert_eq!(find(&single_zero, "CRC1"), "05");
        assert_eq!(find(&single_zero, "CRC8").len(), 2);
        assert_eq!(find(&single_zero, "CRC16").len(), 4);
        assert_eq!(find(&single_zero, "CRC24").len(), 6);
        assert_eq!(find(&single_zero, "CRC32").len(), 8);
    }

    #[test]
    fn rejects_directory_path_cleanly() {
        let dir = std::env::temp_dir();
        let cancel = AtomicBool::new(false);
        let err = hash_file_with_progress(&dir, &all_options(), &cancel, |_| {}).unwrap_err();
        assert!(err.contains("directory"));
    }

    #[test]
    fn pre_cancelled_file_hash_exits_before_io_or_progress() {
        let cancel = AtomicBool::new(true);
        let mut updates = Vec::new();
        let outcome = hash_file_with_progress(
            Path::new("/definitely/nonexistent/deadhash_test_file"),
            &all_options(),
            &cancel,
            |p| updates.push(p),
        )
        .unwrap();

        assert_eq!(outcome, HashOutcome::Cancelled);
        assert!(updates.is_empty());
    }

    #[test]
    fn single_algorithm_large_file_pipeline_matches_hash_bytes() {
        let payload: Vec<u8> = (0..(9 * 1024 * 1024)).map(|i| (i % 199) as u8).collect();
        let temp = TempTestFile::create("single_pipeline", &payload);
        let opts = HashOptions {
            sha256: true,
            ..Default::default()
        };
        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let outcome =
            hash_file_with_progress(temp.path(), &opts, &cancel, |p| updates.push(p)).unwrap();

        match outcome {
            HashOutcome::Completed {
                hashes,
                total_bytes,
                ..
            } => {
                assert_eq!(hashes, hash_bytes(&payload, &opts));
                assert_eq!(total_bytes, payload.len() as u64);
            }
            HashOutcome::Cancelled => panic!("expected completed outcome"),
        }
        assert!(updates.len() >= 2);
        for mid in &updates[..updates.len() - 1] {
            assert!(mid.percentage < 100.0);
        }
        assert!((updates.last().unwrap().percentage - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn hash_bytes_cancellable_supports_cancellation_and_parallel_inputs() {
        let cancel = AtomicBool::new(true);
        assert!(
            hash_bytes_cancellable(b"hello", &all_options(), &cancel)
                .unwrap()
                .is_none()
        );

        let payload: Vec<u8> = (0..(5 * 1024 * 1024)).map(|i| (i % 251) as u8).collect();
        let active = AtomicBool::new(false);
        let parallel_res = hash_bytes_cancellable(&payload, &all_options(), &active)
            .unwrap()
            .unwrap();
        let mut seq_hashers = build_hashers(&all_options());
        for hasher in &mut seq_hashers {
            hasher.update(&payload);
        }
        let expected: Vec<HashResult> = seq_hashers
            .into_iter()
            .map(SingleHasher::finalize)
            .collect();
        assert_eq!(parallel_res, expected);
    }

    #[test]
    fn fast_parallel_pipeline_accounts_all_chunks_cleanly() {
        let payload: Vec<u8> = (0..(18 * 1024 * 1024)).map(|i| (i % 251) as u8).collect();
        let temp = TempTestFile::create("fast_parallel", &payload);
        let opts = HashOptions {
            crc32: true,
            xxh364: true,
            ..Default::default()
        };
        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let outcome =
            hash_file_with_progress(temp.path(), &opts, &cancel, |p| updates.push(p)).unwrap();

        match outcome {
            HashOutcome::Completed {
                hashes,
                total_bytes,
                ..
            } => {
                assert_eq!(hashes, hash_bytes(&payload, &opts));
                assert_eq!(total_bytes, payload.len() as u64);
            }
            HashOutcome::Cancelled => panic!("expected completed outcome"),
        }

        // Progress bytes must be monotonically non-decreasing and end at exact payload length.
        for window in updates.windows(2) {
            assert!(window[1].bytes_processed >= window[0].bytes_processed);
        }
        assert_eq!(
            updates.last().unwrap().bytes_processed,
            payload.len() as u64
        );
        assert!((updates.last().unwrap().percentage - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn reuses_scratch_buffer_across_sequential_files_of_varying_sizes() {
        let empty_file = TempTestFile::create("buf_empty", b"");
        let small_file = TempTestFile::create("buf_small", b"hello");
        let medium_payload: Vec<u8> = (0..(128 * 1024)).map(|i| (i % 251) as u8).collect();
        let medium_file = TempTestFile::create("buf_medium", &medium_payload);

        let opts = HashOptions {
            md5: true,
            sha256: true,
            ..Default::default()
        };
        let cancel = AtomicBool::new(false);
        let mut scratch = Vec::new();

        for (file, expected_bytes) in [
            (&empty_file, b"".as_slice()),
            (&small_file, b"hello".as_slice()),
            (&medium_file, medium_payload.as_slice()),
            (&small_file, b"hello".as_slice()),
        ] {
            let outcome = hash_file_with_progress_buffered(
                file.path(),
                &opts,
                &cancel,
                Some(&mut scratch),
                |_| {},
            )
            .unwrap();
            match outcome {
                HashOutcome::Completed {
                    hashes,
                    total_bytes,
                    ..
                } => {
                    assert_eq!(hashes, hash_bytes(expected_bytes, &opts));
                    assert_eq!(total_bytes, expected_bytes.len() as u64);
                }
                HashOutcome::Cancelled => panic!("expected completed outcome"),
            }
        }
        assert!(scratch.len() >= 128 * 1024);
    }

    #[test]
    fn parallel_size_threshold_respects_hasher_count_and_cost() {
        assert!(!meets_parallel_size_threshold(100 * 1024 * 1024, 0, 10));
        assert!(!meets_parallel_size_threshold(
            SINGLE_PIPELINE_THRESHOLD - 1,
            1,
            6
        ));
        assert!(meets_parallel_size_threshold(
            SINGLE_PIPELINE_THRESHOLD,
            1,
            6
        ));
        assert!(!meets_parallel_size_threshold(
            FAST_PARALLEL_THRESHOLD - 1,
            2,
            2
        ));
        assert!(meets_parallel_size_threshold(FAST_PARALLEL_THRESHOLD, 2, 2));
        assert!(!meets_parallel_size_threshold(PARALLEL_THRESHOLD - 1, 2, 5));
        assert!(meets_parallel_size_threshold(PARALLEL_THRESHOLD, 2, 5));
    }
}
