#include "../MSPlaybackPolicy.h"
#include <assert.h>

int main(void) {
    assert(MSPlaybackTickInterval(0,1,0,0,0)==0.8);
    assert(MSPlaybackTickInterval(1,1,0,0,0)==0.4);
    assert(MSPlaybackTickInterval(0,0,0,0,0)==0.4);
    assert(MSPlaybackTickInterval(0,1,1,0,0)==0.4);
    assert(MSPlaybackTickInterval(0,1,0,1,0)==0.4);
    assert(MSPlaybackTickInterval(0,1,0,0,1)==0.4);
}
