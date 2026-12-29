# Linux arithmetic probe. The restored Android ICK stage owns both
# implementations. GNU assembles their output, compiles the Linux test
# harness and links both static probes.
ICK := ick-stages/armeabi-v7a/bin/arm-linux-gnueabi-gcc
ARM := -marm -march=armv7-a -mfloat-abi=softfp -mfpu=vfpv3-d16
OUT := build/armv7-math
IMPLEMENTATIONS := complex_math_ick complex_math_fallback

.PHONY: test
test: $(addprefix $(OUT)/,$(IMPLEMENTATIONS))
	sha256sum complex_math_ick.c complex_math_fallback.c tests/complex_math_test.c $(OUT)/*.s $(OUT)/*.o
	qemu-arm -cpu cortex-a9 "$(OUT)/complex_math_ick"
	qemu-arm -cpu cortex-a9 "$(OUT)/complex_math_fallback"

$(OUT)/%: %.c complex_math.h tests/complex_math_test.c $(ICK)
	mkdir -p "$(OUT)"
	$(ICK) -std=c11 -fPIC -O2 $(ARM) -Wall -Wextra -Werror -S $< -o "$@.s"
	arm-linux-gnueabi-gcc $(ARM) -c "$@.s" -o "$@.o"
	arm-linux-gnueabi-gcc -std=c11 -O2 $(ARM) -static tests/complex_math_test.c "$@.o" -lm -o "$@"
