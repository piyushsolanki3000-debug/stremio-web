#ifndef MSPlaybackPolicy_h
#define MSPlaybackPolicy_h

#include <stdbool.h>

double MSResumePosition(double savedSeconds, double durationSeconds);
int MSShouldPersistProgress(double seconds, double durationSeconds);

double MSPlaybackTickInterval(int localPlayback, int ready, int seeking, int buffering, int needsFineClock);


// The FSPlayer recovery policy samples progress on the existing playback clock.
typedef enum {
    MSStallNone, MSStallNetwork, MSStallPresentation, MSStallPipeline
} MSStallKind;
MSStallKind MSClassifyStall(double presentationGap, double clockGap, bool networkBuffering);
bool MSCanRecoverStall(MSStallKind kind, double presentationGap, double sinceAttempt, unsigned attempts);

#endif
