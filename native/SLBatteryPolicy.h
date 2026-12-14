#ifndef SLBatteryPolicy_h
#define SLBatteryPolicy_h
#include <stdbool.h>

typedef struct {
    double seconds, drain, benchmarkSeconds, benchmarkDrain;
    unsigned eligibleSessions, benchmarkSessions;
} SLBatteryTotals;

bool SLBatterySegment(double before, double after, double elapsed, double *drain);
bool SLBatteryBufferComparable(double startup, double ongoing, double startupLimit, double ongoingLimit);
bool SLBatterySuspicious(double seconds, double drain);
bool SLBatteryAccumulate(SLBatteryTotals *totals, double start, double end, double lastEnd,
                         double seconds, double drain, bool uninterrupted);
#endif
