//! Tests of the tablet server, named by criterion (CLAUDE.md). Real sockets on 127.0.0.1 (and
//! the machine's own addresses for US-050-AC2); the clock is a `ManualClock` where a criterion
//! names a time limit; the name announcement uses `FakeAnnouncer` except where marked.

mod support;
mod us_050;
mod us_051;
mod us_056;
mod s29_measure;
mod s29_freeze;
mod s29_slides;
mod s32_retry;
mod s33_steps;
