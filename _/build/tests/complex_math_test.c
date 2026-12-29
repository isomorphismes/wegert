#include <float.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#include "../complex_math.h"

static void require_close(double actual, double expected, const char *what) {
    if (!isfinite(actual) || fabs(actual - expected) > 1.0e-9) {
        fprintf(stderr, "%s: got %.17g expected %.17g\n", what, actual, expected);
        exit(1);
    }
}

/* For m copies of (+1, -1), the polynomial is (z² - 1)^m. Pascal's
 * recurrence gives every expected slot without using complex arithmetic.
 * The largest coefficient fits exactly in binary64. */
static void repeated_roots(void) {
    float roots[128] = {0};
    double row[33] = {1.0};
    double coefficients[130];
    for (int pairs = 0; pairs <= 32; ++pairs) {
        if (pairs) {
            roots[4*pairs-4] = 1.0f;
            roots[4*pairs-2] = -1.0f;
            for (int j = pairs; j > 0; --j) row[j] += row[j-1];
        }
        for (int slot = 0; slot < 130; ++slot) coefficients[slot] = NAN;
        wegert_expand_roots_cartesian(roots, 2*pairs, coefficients);
        for (int slot = 0; slot < 130; ++slot) {
            int term = slot >> 2;
            double expected = 0.0;
            if (slot % 4 == 0 && term <= pairs)
                expected = ((pairs-term) & 1) ? -row[term] : row[term];
            /* ICK can multiply in polar form. The residual at angle pi
             * accumulates with each pair, including in the odd term that
             * cancels. Scale by the local binomial and require exact
             * zeros for every unused power above the degree. */
            double tolerance = slot <= 4*pairs + 1
                ? 8.0 * DBL_EPSILON * pairs * row[term] : 0.0;
            if (!isfinite(coefficients[slot]) ||
                fabs(coefficients[slot] - expected) > tolerance) {
                fprintf(stderr, "degree %d slot %d got %.17g expected %.17g\n",
                        2*pairs, slot, coefficients[slot], expected);
                exit(1);
            }
        }
    }
    puts("PASS repeated roots through degree 64, 4290 real and imaginary slots");
}

int main(void) {
    repeated_roots();
    double coefficients[130];
    const float real_roots[] = {1.0f, 0.0f, 2.0f, 0.0f, 5.0f, 0.0f};
    wegert_expand_roots_cartesian(real_roots, 3, coefficients);
    require_close(coefficients[0], -10.0, "real c0");
    require_close(coefficients[1], 0.0, "imag c0");
    require_close(coefficients[2], 17.0, "real c1");
    require_close(coefficients[4], -8.0, "real c2");
    require_close(coefficients[6], 1.0, "real c3");

    const float complex_roots[] = {1.0f, 2.0f, -3.0f, 0.5f};
    wegert_expand_roots_cartesian(complex_roots, 2, coefficients);
    require_close(coefficients[0], -4.0, "complex c0 real");
    require_close(coefficients[1], -5.5, "complex c0 imag");
    require_close(coefficients[2], 2.0, "complex c1 real");
    require_close(coefficients[3], -2.5, "complex c1 imag");
    require_close(coefficients[4], 1.0, "complex c2 real");
    require_close(coefficients[5], 0.0, "complex c2 imag");
    return 0;
}
