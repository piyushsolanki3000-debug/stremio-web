// C counters shared by FFPlayer and the Metal renderer within one Lab player session.
#include <stdatomic.h>
static _Atomic uint64_t labCounters[23];

void FSLabCount(unsigned kind, uint64_t delta) {
    atomic_fetch_add_explicit(&labCounters[kind], delta, memory_order_relaxed);
}
void FSLabMax(unsigned kind, uint64_t value) {
    uint64_t old = atomic_load_explicit(&labCounters[kind], memory_order_relaxed);
    while (old < value && !atomic_compare_exchange_weak_explicit(&labCounters[kind], &old, value,
            memory_order_relaxed, memory_order_relaxed)) {}
}
__attribute__((visibility("default"))) void FSLabResetCounters(void) {
    for (unsigned i = 0; i < 23; i++) atomic_store_explicit(&labCounters[i], 0, memory_order_relaxed);
}
__attribute__((visibility("default"))) uint64_t FSLabReadCounter(unsigned kind) {
    return atomic_load_explicit(&labCounters[kind], memory_order_relaxed);
}
__attribute__((visibility("default"))) NSDictionary *FSLabPipelineCounters(void) {
    NSArray *keys = @[@"videoToolboxFrames", @"softwareFramesRejected", @"gpuSubmissions", @"gpuCompletions",
        @"textureCachePlanes", @"cpuUploadPlanes", @"drawableMisses", @"unchangedRefreshes", @"audioUnderruns",
        @"clockSamples", @"absoluteDriftTotalMs", @"videoAheadMaxMs", @"audioAheadMaxMs", @"decoderInitializations",
        @"videoRefreshIterations", @"demuxReadCalls", @"avioBytesReadHighWater",
        @"audioResampleCalls", @"audioCallbacks", @"displayLinkCallbacks",
        @"queuePacketAllocations", @"queuePacketReuses", @"unselectedNonSubtitlePackets"];
    NSMutableDictionary *values = [NSMutableDictionary dictionaryWithCapacity:keys.count];
    for (unsigned i = 0; i < keys.count; i++) values[keys[i]] = @(FSLabReadCounter(i));
    return values;
}

static _Atomic int labDeadlineMode;
__attribute__((visibility("default"))) void FSLabSetDeadlineMode(int enabled) {
    atomic_store_explicit(&labDeadlineMode, enabled, memory_order_relaxed);
}
int FSLabUseDeadlineScheduling(void) {
    return atomic_load_explicit(&labDeadlineMode, memory_order_relaxed);
}

static _Atomic int labUsePacketCache;
__attribute__((visibility("default"))) void FSLabSetPacketCache(int enabled) {
    atomic_store_explicit(&labUsePacketCache, enabled, memory_order_relaxed);
}
int FSLabUsePacketCache(void) {
    return atomic_load_explicit(&labUsePacketCache, memory_order_relaxed);
}
