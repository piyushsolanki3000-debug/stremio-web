#include "../MSPlaybackPolicy.h"
#include <assert.h>

int main(void) {
    assert(MSClassifyStall(.8, .8, false) == MSStallNone);
    assert(MSClassifyStall(5, .1, false) == MSStallPresentation);
    assert(MSClassifyStall(5, 5, false) == MSStallPipeline);
    assert(MSClassifyStall(5, 5, true) == MSStallNetwork);
    assert(!MSCanRecoverStall(MSStallNetwork, 9, 30, 0));
    assert(MSCanRecoverStall(MSStallNetwork, 10, 30, 0));
    assert(MSCanRecoverStall(MSStallPresentation, 4, 30, 0));
    assert(!MSCanRecoverStall(MSStallPresentation, 10, 7, 1));
    assert(!MSCanRecoverStall(MSStallPresentation, 30, 30, 2));
    assert(!MSCanRecoverStall(MSStallNone, 30, 30, 0));
    return 0;
}
