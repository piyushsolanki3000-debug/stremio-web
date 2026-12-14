#include "SLContainerProbe.h"
#include <string.h>

SLContainer SLDetectContainer(const uint8_t *bytes, size_t length) {
    if (!bytes || length < 4) return SLContainerUnknown;
    static const uint8_t ebml[] = {0x1a, 0x45, 0xdf, 0xa3};
    if (!memcmp(bytes, ebml, sizeof ebml)) return SLContainerEBML;
    if (length >= 8 && !memcmp(bytes+4, "ftyp", 4)) return SLContainerISO;
    if (length >= 7 && !memcmp(bytes, "#EXTM3U", 7)) return SLContainerHLS;
    return SLContainerUnknown;
}
