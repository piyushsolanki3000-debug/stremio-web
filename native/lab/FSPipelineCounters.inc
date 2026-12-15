// C counters shared by FFPlayer and the Metal renderer within one Lab player session.
#include <stdatomic.h>
static _Atomic uint64_t labCounters[29];

void FSLabCount(unsigned kind, uint64_t delta) {
    atomic_fetch_add_explicit(&labCounters[kind], delta, memory_order_relaxed);
}
void FSLabMax(unsigned kind, uint64_t value) {
    uint64_t old = atomic_load_explicit(&labCounters[kind], memory_order_relaxed);
    while (old < value && !atomic_compare_exchange_weak_explicit(&labCounters[kind], &old, value,
            memory_order_relaxed, memory_order_relaxed)) {}
}
__attribute__((visibility("default"))) void FSLabResetCounters(void) {
    for (unsigned i = 0; i < 29; i++) atomic_store_explicit(&labCounters[i], 0, memory_order_relaxed);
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
        @"queuePacketAllocations", @"queuePacketReuses", @"unselectedNonSubtitlePackets", @"nativeSamplesEnqueued", @"nativeBackpressureMisses", @"nativeSubtitleGPUCommits", @"nativeDeliveryCallbacks", @"nativeFormatDescriptionsCreated", @"nativeSampleBuffersCreated"];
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

#include <mach/mach.h>
#include <pthread.h>
#include <time.h>
#import <os/log.h>
#import <os/signpost.h>
static _Atomic int labProfileOperations;
static NSMutableDictionary<NSNumber *, NSDictionary *> *labProfileContexts;
static os_log_t FSLabOperationLog(void) {
    static os_log_t log;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ log = os_log_create("com.stremiolite.lab", "PlaybackOperations"); });
    return log;
}
static _Atomic uint64_t labProfileSeen[4], labProfileSamples[4], labProfileCPU[4], labProfileElapsed[4];
static _Thread_local uint64_t labProfileElapsedStart[4];

__attribute__((visibility("default"))) void FSLabSetOperationProfiling(int enabled) {
    atomic_store_explicit(&labProfileOperations, 0, memory_order_relaxed);
    for (unsigned i = 0; i < 4; i++) {
        atomic_store_explicit(&labProfileSeen[i], 0, memory_order_relaxed);
        atomic_store_explicit(&labProfileSamples[i], 0, memory_order_relaxed);
        atomic_store_explicit(&labProfileCPU[i], 0, memory_order_relaxed);
        atomic_store_explicit(&labProfileElapsed[i], 0, memory_order_relaxed);
    }
    @synchronized (FSMetalView.class) { labProfileContexts = [NSMutableDictionary dictionary]; }
    atomic_store_explicit(&labProfileOperations, enabled, memory_order_relaxed);
}

static uint64_t FSLabCurrentCPU(void) {
    mach_port_t thread = mach_thread_self();
    thread_basic_info_data_t info = {0};
    mach_msg_type_number_t count = THREAD_BASIC_INFO_COUNT;
    kern_return_t result = thread_info(thread, THREAD_BASIC_INFO, (thread_info_t)&info, &count);
    mach_port_deallocate(mach_task_self(), thread);
    if (result != KERN_SUCCESS) return 0;
    return 1 + (uint64_t)(info.system_time.seconds + info.user_time.seconds) * 1000000 +
        (uint64_t)(info.system_time.microseconds + info.user_time.microseconds);
}

static uint64_t FSLabMonotonicMicroseconds(void) {
    struct timespec now = {0};
    if (clock_gettime(CLOCK_MONOTONIC, &now) != 0) return 0;
    return (uint64_t)now.tv_sec * 1000000 + (uint64_t)now.tv_nsec / 1000;
}

uint64_t FSLabProfileBegin(unsigned kind) {
    if (!atomic_load_explicit(&labProfileOperations, memory_order_relaxed)) return 0;
    // Sample one in 64 invocations. No CPU queries run with profiling off.
    if (atomic_fetch_add_explicit(&labProfileSeen[kind], 1, memory_order_relaxed) % 64) return 0;
    uint64_t cpu = FSLabCurrentCPU();
    if (cpu) labProfileElapsedStart[kind] = FSLabMonotonicMicroseconds();
    return cpu;
}

void FSLabProfileEnd(unsigned kind, uint64_t start) {
    if (!start) return;
    uint64_t elapsedEnd = FSLabMonotonicMicroseconds();
    uint64_t elapsedStart = labProfileElapsedStart[kind];
    uint64_t end = FSLabCurrentCPU();
    if (!end || end < start) return;
    if (elapsedStart && elapsedEnd >= elapsedStart)
        atomic_fetch_add_explicit(&labProfileElapsed[kind], elapsedEnd - elapsedStart, memory_order_relaxed);
    uint64_t previous = atomic_fetch_add_explicit(&labProfileSamples[kind], 1, memory_order_relaxed);
    if (!previous) {
        @autoreleasepool {
            char name[64] = "";
            pthread_getname_np(pthread_self(), name, sizeof(name));
            uint64_t threadID = 0;
            pthread_threadid_np(NULL, &threadID);
            const char *label = dispatch_queue_get_label(DISPATCH_CURRENT_QUEUE_LABEL);
            NSDictionary *context = @{@"threadID":@(threadID),
                @"threadName": [NSString stringWithUTF8String:name] ?: @"",
                @"queueLabel": label ? ([NSString stringWithUTF8String:label] ?: @"") : @""};
            @synchronized (FSMetalView.class) { labProfileContexts[@(kind)] = context; }
        }
    }
    if (@available(iOS 12.0, *)) {
        os_signpost_event_emit(FSLabOperationLog(), OS_SIGNPOST_ID_EXCLUSIVE,
            "Playback operation sample", "operation=%{public}u CPU_microseconds=%{public}llu",
            kind, (unsigned long long)(end-start));
    }
    atomic_fetch_add_explicit(&labProfileCPU[kind], end - start, memory_order_relaxed);
}

__attribute__((visibility("default"))) NSDictionary *FSLabOperationProfile(void) {
    NSArray *labels = @[@"av_read_frame", @"packet_queue_put", @"swr_convert", @"Video presentation (active backend)"];
    NSMutableDictionary *report = [NSMutableDictionary dictionary];
    NSDictionary *contexts;
    @synchronized (FSMetalView.class) { contexts = [labProfileContexts copy]; }
    for (unsigned i = 0; i < labels.count; i++) {
        uint64_t samples = atomic_load_explicit(&labProfileSamples[i], memory_order_relaxed);
        if (samples) report[labels[i]] = @{
            @"calls": @(atomic_load_explicit(&labProfileSeen[i], memory_order_relaxed)),
            @"samples": @(samples), @"firstObservedContext": contexts[@(i)] ?: @{},
            @"sampledCPUSeconds": @(atomic_load_explicit(&labProfileCPU[i], memory_order_relaxed)/1e6),
            @"sampledElapsedSeconds": @(atomic_load_explicit(&labProfileElapsed[i], memory_order_relaxed)/1e6)};
    }
    return report;
}
