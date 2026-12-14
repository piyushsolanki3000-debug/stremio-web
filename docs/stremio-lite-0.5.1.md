# Stremio Lite v0.5.1

Build 56 retains bundle identifier `com.stremiolite.legacy`, the existing IPA signing workflow, and the iOS 12.0 minimum. The device target is iPad mini 2 on iOS 12.5.8.

## Before and after

| Area | v0.5.0 | v0.5.1 |
|---|---|---|
| Source ranking | 1080p priority, container and provider preferences | Retains resolution priority. Favors compatible H.264 MP4 when other factors are comparable, accounts for explicit embedded subtitle needs and applies a small penalty to unusually high known video bitrate. File size does not affect ranking. |
| Engines | Direct AVPlayer and direct VLC with container probing and fallback | Preserves both engines and fallback. AVPlayer codec metadata is read asynchronously after readiness. Buffering intervals and startup picture-loss counters are captured where available. |
| Native workload | 400 ms playback tick and five-second routine bridge updates | Shares a VLC state read per tick, skips unused subtitle work and sends routine bridge updates every eight seconds after the first five-second checkpoint. Seek, close, completion and credits crossing remain immediate. |
| Battery aggregation | Weighted totals included long sessions with unchanged readings | Records raw observations, screens new long zero-drain and overlapping samples, tracks short intervals and separates everyday estimates from benchmark-eligible samples. Historical totals remain intact. |
| Diagnostics | Lifetime version totals and playback engine paths | Adds eligible session counts, category rates and estimates, brightness range, sample freshness indicators, bridge rates, normalised native CPU and observable buffering. |

## Device measurements and investigation

The supplied 39.6-minute AVPlayer session measured 12.1% per hour and 31.7 native CPU seconds. The 45.7-minute VLC session measured 17.1% per hour and 606.4 native CPU seconds. This is about 1.3% versus 22.1% of one core averaged over elapsed playback. Those are native process figures. They exclude WebKit subprocesses and system services, and the sources, brightness and playback conditions differed.

The reported 10.3% per hour dashboard figure can be depressed by a 32.9-minute unchanged reading. That interval supplied denominator time without measured drain. Neither picture output nor battery endpoints establish why the reading stayed unchanged. New sessions with 30 minutes or more of eligible playback and zero measured drain are labelled for review and excluded from both rates. Short unchanged readings still contribute to everyday totals. Charging, background activity, pauses and observed stalls split eligible intervals. The benchmark also requires measurable drain, at least 10 eligible minutes, and the absence of recorded interruptions, substantial brightness changes and elevated endpoint thermal state. It remains an eligibility filter rather than evidence of a controlled experiment. Historical totals retain their original rules and legacy raw samples can show a review flag.

VLC still requests acceleration with `--avcodec-hw=any` in the verified MobileVLCKit 3.7.4 build. No application-level frame conversion or extra video surface was added. The existing VLC drawable, buffering policy and AVPlayerLayer remain in place. The public interfaces used here do not expose the active decoder. Device capability, the acceleration request, codec and frame counters do not prove which decoder was used. Hardware and software decoding remain unverified. The lossless remux experiment remains a workstation tool.

The AVPlayer startup result includes playback readiness, network loading and an exact resume seek where applicable. The supplied dropped-frame number does not reveal root cause. The app now reports startup and aggregate drop counters when AVPlayer provides them, and observed buffering when the engine indicates waiting at a stationary playback clock. VLC displays a dropped-picture share when it provides both counters. No network buffer was reduced and no quality setting changed.

The most defensible quantitative expectation is routine progress traffic falling from about 12 to 7.5 messages per minute during uninterrupted playback. Actual total bridge traffic will vary. Battery, native CPU and startup targets are unmeasured. For scale only, moving a comparable eligible session from the reported 17.1% VLC rate to the reported 12.1% AVPlayer rate would save five percentage points of battery per hour. These unmatched sessions cannot establish that gain for v0.5.1.

## Checks

- C battery policy tests cover weighted short episodes, zero-drain screening, invalid intervals, pause or charging exclusions, duplicate and overlapping intervals, and separate version totals.
- Node source ranking tests cover compatible 1080p MP4, 1080p MKV versus 720p, embedded subtitle hints, codec and provider preference, and bitrate versus file size.
- Browser fixtures exercise seek sequencing, skip actions, completion, episode and audio controls, offline handoff, and clearing Watch History without altering progress.
- On the physical iPad, install over v0.5.0 and check account information, downloads and historical diagnostics. Compare equivalent direct 1080p MP4 and MKV sessions at fixed brightness and network conditions. Include an interruption, a charge transition, several short episodes, multiple audio tracks, and seeking across Skip Intro and Skip Credits. Verify the final timestamp in Continue Watching and on another signed-in device.
