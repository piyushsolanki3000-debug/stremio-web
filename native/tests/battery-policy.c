#include "../SLBatteryPolicy.h"
#include <assert.h>
#include <math.h>

int main(void) {
    double drain=0;
    assert(SLBatteryBufferComparable(.4,0,2,1));
    assert(SLBatteryBufferComparable(1.5,.4,2,1));
    assert(!SLBatteryBufferComparable(.4,1.5,2,1));
    assert(!SLBatteryBufferComparable(2.1,0,2,1));
    assert(SLBatterySegment(.52,.51,300,&drain));
    assert(fabs(drain-1)<1e-9);
    assert(SLBatterySegment(.51,.51,300,&drain) && drain==0);
    assert(!SLBatterySegment(.51,.53,60,&drain)); // external power raises the reading
    assert(!SLBatterySegment(-1,-1,60,&drain));
    assert(!SLBatterySegment(.6,.4,0,&drain));
    assert(!SLBatterySegment(1.1,.5,60,&drain));

    SLBatteryTotals totals={0};
    assert(SLBatteryAccumulate(&totals,100,400,0,300,1,true));
    assert(SLBatteryAccumulate(&totals,400,700,400,300,0,true));
    assert(totals.seconds==600 && totals.drain==1 && totals.eligibleSessions==2);
    assert(totals.benchmarkSeconds==0); // short episodes contribute to everyday totals
    assert(!SLBatteryAccumulate(&totals,700,2674,700,1974,0,true));
    assert(!SLBatteryAccumulate(&totals,400,700,700,300,0,true)); // duplicate
    assert(!SLBatteryAccumulate(&totals,690,800,700,110,1,true)); // overlap
    assert(!SLBatteryAccumulate(&totals,700,800,700,110,1,true)); // impossible sum
    assert(SLBatteryAccumulate(&totals,800,2000,700,900,3,false)); // pause or charging interval
    assert(totals.benchmarkSeconds==0 && totals.seconds==1500);
    assert(SLBatteryAccumulate(&totals,2000,3200,2000,1200,4,true));
    assert(totals.benchmarkSeconds==1200 && totals.benchmarkDrain==4 && totals.benchmarkSessions==1);
    assert(fabs(totals.drain*3600/totals.seconds-10.6666667)<1e-6);
    SLBatteryTotals nextVersion={0};
    assert(SLBatteryAccumulate(&nextVersion,1,701,0,700,2,true));
    assert(nextVersion.eligibleSessions==1 && totals.eligibleSessions==4);
}
