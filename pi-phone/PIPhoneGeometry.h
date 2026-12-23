#pragma once
#include <math.h>

typedef struct { double x, y, width, height; } PIPhoneRect;

static inline PIPhoneRect PIPhoneVisibleVideo(double width, double height, double videoWidth, double videoHeight) {
    if (videoWidth <= 0 || videoHeight <= 0) return (PIPhoneRect){0,0,width,height};
    double scale=fmin(width/videoWidth,height/videoHeight);
    double w=videoWidth*scale,h=videoHeight*scale;
    return (PIPhoneRect){(width-w)/2,(height-h)/2,w,h};
}

static inline PIPhoneRect PIPhoneIntersect(PIPhoneRect video,PIPhoneRect safe) {
    double x=fmax(video.x,safe.x),y=fmax(video.y,safe.y);
    double w=fmin(video.x+video.width,safe.x+safe.width)-x;
    double h=fmin(video.y+video.height,safe.y+safe.height)-y;
    return w>0&&h>0 ? (PIPhoneRect){x,y,w,h} : safe;
}

static inline double PIPhoneCaptionY(PIPhoneRect safe,double height,double adjustment,double controlsTop,int visible) {
    double edge=safe.y+safe.height-fmax(4,safe.height*.045);
    if(visible)edge=fmin(edge,controlsTop-4);
    return fmax(safe.y,fmin(safe.y+safe.height-height,edge-height-adjustment));
}

static inline PIPhoneRect PIPhoneSeekFrame(double width,double height,double left,double right,double bottom) {
    return (PIPhoneRect){left,height-bottom-92,fmax(0,width-left-right),44};
}

static inline PIPhoneRect PIPhoneTransportFrame(double width,double height,double bottom) {
    double controls=fmin(340,width*.68);
    return (PIPhoneRect){(width-controls)/2,height-bottom-44,controls,44};
}
