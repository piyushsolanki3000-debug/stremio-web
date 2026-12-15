#ifndef SL_READ_AHEAD_H
#define SL_READ_AHEAD_H
#include <stddef.h>

enum { SLRangeStartup = 256 * 1024, SLRangeMedium = 512 * 1024,
       SLRangeLarge = 1024 * 1024, SLRangeMaximum = 2 * 1024 * 1024 };

static inline size_t SLRangeNextWindow(size_t previous, double elapsed, int lowMemory) {
    if (lowMemory) return SLRangeStartup;
    if (previous < SLRangeMedium) return SLRangeMedium;
    if (elapsed <= 0 || elapsed > 1.5) return SLRangeMedium;
    if (previous >= SLRangeLarge && elapsed <= 0.35) return SLRangeMaximum;
    return SLRangeLarge;
}
#endif
