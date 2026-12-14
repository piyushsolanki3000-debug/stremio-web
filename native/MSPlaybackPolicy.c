#include "MSPlaybackPolicy.h"
#include <math.h>

int MSShouldPersistProgress(double seconds, double durationSeconds) {
    return isfinite(seconds) && isfinite(durationSeconds) &&
           durationSeconds > 10.0 && seconds >= 5.0 &&
           seconds < durationSeconds - 10.0;
}

double MSResumePosition(double savedSeconds, double durationSeconds) {
    return MSShouldPersistProgress(savedSeconds, durationSeconds) ? savedSeconds : 0.0;
}

double MSPlaybackTickInterval(int localPlayback, int ready, int seeking, int buffering, int needsFineClock) {
    return localPlayback || !ready || seeking || buffering || needsFineClock ? 0.4 : 0.8;
}

MSStallKind MSClassifyStall(double presentationGap, double clockGap, bool networkBuffering) {
    if (presentationGap < 3.0) return MSStallNone;
    if (networkBuffering) return MSStallNetwork;
    if (clockGap < 3.0) return MSStallPresentation;
    return MSStallPipeline;
}

bool MSCanRecoverStall(MSStallKind kind, double presentationGap, double sinceAttempt, unsigned attempts) {
    return kind != MSStallNone && attempts < 2 && sinceAttempt >= 8.0 &&
        presentationGap >= (kind == MSStallNetwork ? 10.0 : 4.0);
}
