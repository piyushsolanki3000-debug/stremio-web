#include <CoreMedia/CoreMedia.h>
#include <assert.h>
#include <stdlib.h>
#include <string.h>

static void releasePacket(void *context, void *memory, size_t size) {
    unsigned *released = context;
    assert(memory && size == 16);
    ++*released;
    free(memory);
}

int main(void) {
    for (unsigned i = 0; i < 2048; i++) {
        unsigned released = 0;
        uint8_t *packet = malloc(16);
        assert(packet);
        memset(packet, 0x7d, 16);
        CMBlockBufferCustomBlockSource source = {
            kCMBlockBufferCustomBlockSourceVersion, NULL, releasePacket, &released
        };
        CMBlockBufferRef block = NULL;
        assert(CMBlockBufferCreateWithMemoryBlock(kCFAllocatorDefault, packet, 16,
                NULL, &source, 0, 16, 0, &block) == noErr);
        CMSampleBufferRef sample = NULL;
        CMSampleTimingInfo timing = {CMTimeMake(1, 24), CMTimeMake(i, 24), kCMTimeInvalid};
        size_t size = 16;
        assert(CMSampleBufferCreateReady(kCFAllocatorDefault, block, NULL, 1,
                1, &timing, 1, &size, &sample) == noErr);
        CFRelease(block);
        assert(released == 0);
        char *data = NULL;
        assert(CMBlockBufferGetDataPointer(CMSampleBufferGetDataBuffer(sample), 0,
                NULL, NULL, &data) == noErr);
        assert((uint8_t *)data == packet && (uint8_t)data[15] == 0x7d);
        CFRelease(sample);
        assert(released == 1);
    }
    return 0;
}
