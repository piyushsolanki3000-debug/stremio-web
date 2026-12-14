#ifndef MSPlaybackPolicy_h
#define MSPlaybackPolicy_h

double MSResumePosition(double savedSeconds, double durationSeconds);
int MSShouldPersistProgress(double seconds, double durationSeconds);

double MSPlaybackTickInterval(int localPlayback, int ready, int seeking, int buffering, int needsFineClock);

#endif
