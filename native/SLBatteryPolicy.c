#include "SLBatteryPolicy.h"
#include <math.h>

bool SLBatterySegment(double before, double after, double elapsed, double *drain) {
    if (!isfinite(before) || !isfinite(after) || !isfinite(elapsed) ||
        before > 1 || after < 0 || before < after || elapsed <= 0)
        return false;
    *drain = (before-after)*100;
    return true;
}

bool SLBatteryBufferComparable(double startup, double ongoing, double startupLimit, double ongoingLimit) {
    return startup >= 0 && ongoing >= 0 && startup <= startupLimit && ongoing <= ongoingLimit;
}

bool SLBatterySuspicious(double seconds, double drain) {
    return seconds >= 1800 && drain <= 0;
}

bool SLBatteryAccumulate(SLBatteryTotals *totals, double start, double end, double lastEnd,
                         double seconds, double drain, bool uninterrupted) {
    if (!isfinite(seconds) || !isfinite(drain) || !isfinite(start) || !isfinite(end) ||
        start < lastEnd || end <= start || seconds <= 0 || seconds > end-start+0.01 ||
        drain < 0 || drain > 100 || SLBatterySuspicious(seconds,drain))
        return false;
    totals->seconds += seconds;
    totals->drain += drain;
    totals->eligibleSessions++;
    if (uninterrupted && seconds >= 600 && drain > 0) {
        totals->benchmarkSeconds += seconds;
        totals->benchmarkDrain += drain;
        totals->benchmarkSessions++;
    }
    return true;
}
