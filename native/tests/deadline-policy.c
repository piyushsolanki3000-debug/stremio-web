#include "../lab/FSDeadlinePolicy.h"
#include <assert.h>
#include <stdio.h>

static unsigned iterations(double hz, int scheduled) {
    double t = 0;
    unsigned iterations = 0;
    for (unsigned frame = 1; frame <= (unsigned)(10 * hz); ++frame) {
        const double due = frame / hz;
        // Model a 10 ms refresh-loop recheck after presenting the previous frame.
        if (frame > 1) t += .010;
        while (t < due - .000001) {
            double wait = FSLabVideoWait(due - t, .010, scheduled);
            assert(t + wait <= due + .000001);
            t += wait;
            ++iterations;
        }
        ++iterations;
    }
    return iterations;
}

int main(void) {
    assert(FSLabVideoWait(-.02, .01, 1) == 0);
    assert(FSLabVideoWait(.001, .01, 1) == .001);
    assert(FSLabVideoWait(.5, .01, 0) == .01);
    assert(FSLabVideoWait(.5, .01, 1) == .042);
    for (unsigned hz = 24; hz <= 60; hz += 6) {
        unsigned before = iterations(hz, 0), after = iterations(hz, 1);
        assert(after <= before);
        printf("%u fps: %u legacy vs %u deadline scheduler iterations per 10 simulated seconds\n", hz, before, after);
    }
}
