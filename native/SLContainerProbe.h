#ifndef SLContainerProbe_h
#define SLContainerProbe_h
#include <stddef.h>
#include <stdint.h>

typedef enum { SLContainerUnknown, SLContainerISO, SLContainerEBML, SLContainerHLS } SLContainer;
SLContainer SLDetectContainer(const uint8_t *bytes, size_t length);
#endif
