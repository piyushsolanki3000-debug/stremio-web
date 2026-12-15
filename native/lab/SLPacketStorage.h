#ifndef SL_PACKET_STORAGE_H
#define SL_PACKET_STORAGE_H
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// Compare byte offsets without overflowing either pointer.
static inline bool SLPacketFitsStorage(const void *data, size_t size,
                                       const void *storage, size_t length) {
    uintptr_t address = (uintptr_t)data, base = (uintptr_t)storage;
    return data && storage && size && address >= base &&
        address - base <= length && size <= length - (address - base);
}
#endif
