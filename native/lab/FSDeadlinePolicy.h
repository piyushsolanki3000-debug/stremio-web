#ifndef FSDeadlinePolicy_h
#define FSDeadlinePolicy_h

static inline double FSLabVideoWait(double deadline, double legacyWait, int enabled) {
    if (deadline <= 0) return 0;
    const double limit = enabled ? .042 : legacyWait;
    return deadline < limit ? deadline : limit;
}
#endif
