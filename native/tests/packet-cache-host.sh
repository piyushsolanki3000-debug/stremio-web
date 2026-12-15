#!/usr/bin/env bash
# Compile the actual patched FIFO control code against a minimal host shim.
set -euo pipefail
source_dir=${1:?Pass the patched FSPlayer source directory}
workspace=$(mktemp -d)
trap 'rm -rf "$workspace"' EXIT
cp "$source_dir/ijkmedia/ijkplayer/ff_packet_list.c" "$workspace/"
cat > "$workspace/ff_packet_list.h" <<'SHIM'
#include <assert.h>
#include <errno.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define FFMAX(a,b) ((a)>(b)?(a):(b))
#define FF_ARRAY_ELEMS(a) (sizeof(a)/sizeof(*(a)))
#define MIN_PKT_DURATION 15
#define AVERROR(n) (-(n))
#define AV_FIFO_FLAG_AUTO_GROW 0
#define AV_LOG_FATAL 0
#define av_log(...) ((void)0)
typedef struct { int size, stream_index; int64_t duration; void *payload; } AVPacket;
typedef struct { AVPacket *pkt; int serial; } MyAVPacketList;
typedef struct { MyAVPacketList entries[256]; size_t head, count; } AVFifo;
typedef struct {
    AVFifo *pkt_list; int nb_packets, size; int64_t duration;
    int abort_request, serial; void *mutex, *cond;
    AVPacket *labPacketCache[16]; unsigned labPacketCacheCount;
} PacketQueue;
static AVFifo *av_fifo_alloc2(size_t n, size_t stride, int flags) {
    (void)n; (void)stride; (void)flags;
    return calloc(1, sizeof(AVFifo));
}
static void av_fifo_freep2(AVFifo **q) { free(*q); *q = NULL; }
static size_t av_fifo_can_write(const AVFifo *q) { return 256 - q->count; }
static int av_fifo_grow2(AVFifo *q, size_t n) { (void)q; (void)n; return -1; }
static int av_fifo_write(AVFifo *q, const MyAVPacketList *value, size_t n) {
    assert(n == 1 && q->count < 256);
    q->entries[(q->head + q->count++) % 256] = *value;
    return 0;
}
static int av_fifo_read(AVFifo *q, MyAVPacketList *value, size_t n) {
    assert(n == 1);
    if (!q->count) return -1;
    *value = q->entries[q->head++ % 256];
    q->count--;
    return 0;
}
static AVPacket *av_packet_alloc(void) { return calloc(1, sizeof(AVPacket)); }
static void av_packet_unref(AVPacket *pkt) { free(pkt->payload); memset(pkt, 0, sizeof(*pkt)); }
static void av_packet_free(AVPacket **pkt) { av_packet_unref(*pkt); free(*pkt); *pkt = NULL; }
static void av_packet_move_ref(AVPacket *out, AVPacket *in) { *out = *in; memset(in, 0, sizeof(*in)); }
// Single-threaded fixture exercises ownership and serials, not SDL concurrency.
#define SDL_CreateMutex() ((void *)1)
#define SDL_CreateCond() ((void *)1)
#define SDL_LockMutex(...) ((void)0)
#define SDL_UnlockMutex(...) ((void)0)
#define SDL_CondSignal(...) ((void)0)
#define SDL_CondWait(...) abort()
#define SDL_DestroyMutex(...) ((void)0)
#define SDL_DestroyCond(...) ((void)0)
SHIM
cat > "$workspace/test.c" <<'TEST'
#include "ff_packet_list.c"
#include <stdio.h>
static uint64_t counts[24];
static int reuse;
void FSLabCount(unsigned id, uint64_t value) { counts[id] += value; }
int FSLabUsePacketCache(void) { return reuse; }
uint64_t FSLabProfileBegin(unsigned kind) { (void)kind; return 0; }
void FSLabProfileEnd(unsigned kind, uint64_t time) { (void)kind; (void)time; }

static void enqueue(PacketQueue *q, int value) {
    AVPacket packet = {.size = 12, .duration = 20, .payload = malloc(sizeof(int))};
    *(int *)packet.payload = value;
    assert(packet_queue_put(q, &packet) == 0 && !packet.payload);
}
static void verify(int mode) {
    memset(counts, 0, sizeof(counts));
    reuse = mode;
    PacketQueue q;
    assert(packet_queue_init(&q) == 0);
    packet_queue_start(&q);
    const int serial = q.serial;
    for (int i = 0; i < 10000; ++i) {
        enqueue(&q, i);
        AVPacket result = {0};
        int receivedSerial = 0;
        assert(packet_queue_get(&q, &result, 0, &receivedSerial) == 1);
        assert(receivedSerial == serial && *(int *)result.payload == i);
        av_packet_unref(&result);
    }
    assert(q.nb_packets == 0 && q.size == 0 && q.duration == 0);
    assert(counts[20] == (mode ? 1 : 10000));
    assert(counts[21] == (mode ? 9999 : 0));
    printf("cache=%d: %llu allocations, %llu reuses over 10000 measured moves\n",
        mode, (unsigned long long)counts[20], (unsigned long long)counts[21]);
    for (int i = 0; i < 32; ++i) enqueue(&q, i);
    for (int i = 0; i < 32; ++i) {
        AVPacket result = {0};
        assert(packet_queue_get(&q, &result, 0, NULL) == 1 && *(int *)result.payload == i);
        av_packet_unref(&result);
    }
    assert(q.labPacketCacheCount <= 16);
    enqueue(&q, 42);
    packet_queue_flush(&q);
    assert(q.serial == serial + 1 && q.nb_packets == 0);
    packet_queue_abort(&q);
    AVPacket aborted = {.payload = malloc(1)};
    assert(packet_queue_put(&q, &aborted) < 0 && !aborted.payload);
    packet_queue_destroy(&q);
}
int main(void) { verify(0); verify(1); }
TEST
"${CC:-cc}" -std=c11 -fsanitize=address,undefined "$workspace/test.c" -o "$workspace/test"
ASAN_OPTIONS=detect_leaks=$([ "$(uname -s)" = Linux ] && echo 1 || echo 0) "$workspace/test"
