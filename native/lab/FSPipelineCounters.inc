// C counters shared by FFPlayer and the Metal renderer within one Lab player session.
#include <stdatomic.h>
static _Atomic uint64_t labCounters[14];

void FSLabCount(unsigned kind, uint64_t delta) {
    atomic_fetch_add_explicit(&labCounters[kind], delta, memory_order_relaxed);
}
void FSLabMax(unsigned kind, uint64_t value) {
    uint64_t old = atomic_load_explicit(&labCounters[kind], memory_order_relaxed);
    while (old < value && !atomic_compare_exchange_weak_explicit(&labCounters[kind], &old, value,
            memory_order_relaxed, memory_order_relaxed)) {}
}
__attribute__((visibility("default"))) void FSLabResetCounters(void) {
    for (unsigned i = 0; i < 14; i++) atomic_store_explicit(&labCounters[i], 0, memory_order_relaxed);
}
__attribute__((visibility("default"))) uint64_t FSLabReadCounter(unsigned kind) {
    return atomic_load_explicit(&labCounters[kind], memory_order_relaxed);
}
__attribute__((visibility("default"))) NSDictionary *FSLabPipelineCounters(void) {
    NSArray *keys = @[@"videoToolboxFrames", @"softwareFramesRejected", @"gpuSubmissions", @"gpuCompletions",
        @"textureCachePlanes", @"cpuUploadPlanes", @"drawableMisses", @"unchangedRefreshes", @"audioUnderruns",
        @"clockSamples", @"absoluteDriftTotalMs", @"videoAheadMaxMs", @"audioAheadMaxMs", @"decoderInitializations"];
    NSMutableDictionary *values = [NSMutableDictionary dictionaryWithCapacity:keys.count];
    for (unsigned i = 0; i < keys.count; i++) values[keys[i]] = @(FSLabReadCounter(i));
    return values;
}
