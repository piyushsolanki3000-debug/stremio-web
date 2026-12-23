#include "PIPhoneGeometry.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static void fixture(int controls) {
    PIPhoneRect video=PIPhoneVisibleVideo(852,393,1920,800);
    PIPhoneRect visible=PIPhoneIntersect(video,(PIPhoneRect){62,0,728,372});
    PIPhoneRect seek=PIPhoneSeekFrame(852,393,62,62,21);
    PIPhoneRect transport=PIPhoneTransportFrame(852,393,21);
    double y=PIPhoneCaptionY(visible,38,0,seek.y+seek.height/2-4,controls);
    puts("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 852 393\"><rect width=\"852\" height=\"393\" fill=\"#0b1018\"/>");
    printf("<rect x=\"%.1f\" y=\"%.1f\" width=\"%.1f\" height=\"%.1f\" fill=\"#293e54\"/>",video.x,video.y,video.width,video.height);
    puts("<g font-family=\"system-ui\" fill=\"white\" text-anchor=\"middle\"><text x=\"426\" y=\"36\">Landscape geometry fixture · synthetic viewport</text>");
    if(controls){
        printf("<rect x=\"%.1f\" y=\"%.1f\" width=\"%.1f\" height=\"4\" rx=\"2\" fill=\"#c9cdd2\"/>",seek.x,seek.y+seek.height/2-2,seek.width);
        printf("<text x=\"426\" y=\"%.1f\">◀◀　　　 ▶　　　 ▶▶</text>",transport.y+transport.height*.65);
    }
    printf("<rect x=\"306\" y=\"%.1f\" width=\"240\" height=\"38\" rx=\"5\" fill=\"#121922\"/><text x=\"426\" y=\"%.1f\">Example subtitle placement</text></g></svg>\n",y,y+24);
}

int main(int argc,char **argv) {
    PIPhoneRect safe={62,0,728,372};
    PIPhoneRect seek=PIPhoneSeekFrame(852,393,62,62,21);
    PIPhoneRect transport=PIPhoneTransportFrame(852,393,21);
    assert(seek.height==44 && transport.height==44);
    assert(transport.y+transport.height==372);
    const double formats[][2]={{1920,1080},{1920,800},{1440,1080},{0,0}};
    for(unsigned i=0;i<sizeof(formats)/sizeof(*formats);i++){
        PIPhoneRect video=PIPhoneVisibleVideo(852,393,formats[i][0],formats[i][1]);
        PIPhoneRect visible=PIPhoneIntersect(video,safe);
        double hidden=PIPhoneCaptionY(visible,38,0,seek.y+seek.height/2-4,0);
        double shown=PIPhoneCaptionY(visible,38,0,seek.y+seek.height/2-4,1);
        assert(shown<=hidden);
        assert(shown>=visible.y && hidden+38<=visible.y+visible.height);
        assert(shown+38<=seek.y+seek.height/2-8);
        assert(visible.x>=safe.x && visible.x+visible.width<=safe.x+safe.width);
    }
    if(argc==2)fixture(!strcmp(argv[1],"shown"));
    return 0;
}
