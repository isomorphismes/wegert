#include <float.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#include "../complex_math.h"

enum { max_degree = 64, slots = 2 * (max_degree + 1) };
static int checked_slots;

static void expand(const float *roots, int degree, double *actual) {
    for (int slot = 0; slot < slots; ++slot) actual[slot] = NAN;
    wegert_expand_roots_cartesian(roots, degree, actual);
}

static void check_coefficient(const char *name, int degree, int power, const double *actual,
                              double real, double imag, double tolerance) {
    int slot = 2 * power;
    if (!isfinite(actual[slot]) || !isfinite(actual[slot + 1]) ||
        fabs(actual[slot] - real) > tolerance ||
        fabs(actual[slot + 1] - imag) > tolerance) {
        fprintf(stderr, "%s degree %d c%d got (%.17g, %.17g) expected (%.17g, %.17g)\n",
                name, degree, power, actual[slot], actual[slot + 1], real, imag);
        exit(1);
    }
    checked_slots += 2;
}

static void check_expansion(const char *name, const float *roots, int degree,
                            const double *expected) {
    double actual[slots];
    expand(roots, degree, actual);
    for (int power = 0; power <= max_degree; ++power) {
        int slot = 2 * power;
        double real = power <= degree ? expected[slot] : 0.0;
        double imag = power <= degree ? expected[slot + 1] : 0.0;
        /* Polar multiplication can leave a residual on the other axis.
         * Scale by this coefficient only. Padding must be exactly zero. */
        double tolerance = 8.0 * DBL_EPSILON * degree * (fabs(real) + fabs(imag));
        check_coefficient(name, degree, power, actual, real, imag, tolerance);
    }
}

static void cubic_permutations(void) {
    /* (z - 1)(z - 2)(z - i) = z³ - (3 + i)z² + (2 + 3i)z - 2i. */
    const double expected[] = {0, -2, 2, 3, -3, -1, 1, 0};
    const float roots[][6] = {
        {1, 0, 2, 0, 0, 1}, {2, 0, 1, 0, 0, 1},
        {1, 0, 0, 1, 2, 0}, {2, 0, 0, 1, 1, 0},
        {0, 1, 1, 0, 2, 0}, {0, 1, 2, 0, 1, 0},
    };
    for (size_t order = 0; order < sizeof roots / sizeof roots[0]; ++order) {
        char name[32];
        snprintf(name, sizeof name, "cubic permutation %zu", order + 1);
        check_expansion(name, roots[order], 3, expected);
    }
}

/* Move the only non-real root through every input slot, including the
 * last slot at capacity. Extra zeros multiply the cubic by z^(degree-3).
 * No polynomial expansion routine participates in this reference. */
static void shifted_cubics(void) {
    for (int degree = 3; degree <= max_degree; ++degree) {
        double expected[slots] = {0};
        int offset = 2 * (degree - 3);
        expected[offset + 1] = -2;
        expected[offset + 2] = 2;
        expected[offset + 3] = 3;
        expected[offset + 4] = -3;
        expected[offset + 5] = -1;
        expected[offset + 6] = 1;
        for (int position = 0; position < degree; ++position) {
            float roots[2 * max_degree] = {0};
            roots[2 * position + 1] = 1;
            roots[2 * ((position + 1) % degree)] = 1;
            roots[2 * ((position + 2) % degree)] = 2;
            char name[48];
            snprintf(name, sizeof name, "shifted cubic i at index %d", position);
            check_expansion(name, roots, degree, expected);
        }
    }
}

/* Each (+i, -i) pair contributes z² + 1. Append one or two roots 1+i.
 * The coefficients of (z² + 1)^m are binomials, small enough to be exact
 * in binary64. Distribute the final linear or quadratic factor explicitly. */
static void complex_degrees(void) {
    double row[max_degree / 2] = {1};
    for (int pairs = 0; pairs < max_degree / 2; ++pairs) {
        float roots[2 * max_degree] = {0};
        for (int j = 0; j < pairs; ++j) {
            roots[4*j + 1] = 1;
            roots[4*j + 3] = -1;
        }
        roots[4*pairs] = roots[4*pairs + 1] = 1;
        roots[4*pairs + 2] = roots[4*pairs + 3] = 1;

        double odd[slots] = {0}, even[slots] = {0};
        for (int j = pairs; j > 0; --j) row[j] += row[j-1];
        for (int j = 0; j <= pairs; ++j) {
            int slot = 4*j;  /* real part of z^(2j) */
            /* z - (1 + i) */
            odd[slot] = odd[slot + 1] = -row[j];
            odd[slot + 2] = row[j];
            /* z² - (2 + 2i)z + 2i */
            even[slot + 1] = 2 * row[j];
            even[slot + 2] = even[slot + 3] = -2 * row[j];
            even[slot + 4] = row[j];
        }
        check_expansion("complex roots", roots, 2*pairs + 1, odd);
        check_expansion("complex roots", roots, 2*pairs + 2, even);
    }
}

/* For m copies of (+1, -1), the polynomial is (z² - 1)^m. Pascal's
 * recurrence gives every expected slot without using complex arithmetic.
 * The largest coefficient fits exactly in binary64. */
static void repeated_roots(void) {
    float roots[2 * max_degree] = {0};
    double row[max_degree / 2 + 1] = {1.0};
    double coefficients[slots];
    for (int pairs = 0; pairs <= max_degree / 2; ++pairs) {
        if (pairs) {
            roots[4*pairs-4] = 1.0f;
            roots[4*pairs-2] = -1.0f;
            for (int j = pairs; j > 0; --j) row[j] += row[j-1];
        }
        expand(roots, 2*pairs, coefficients);
        for (int power = 0; power <= max_degree; ++power) {
            int term = power / 2;
            double expected = 0.0;
            if (power % 2 == 0 && term <= pairs)
                expected = ((pairs-term) & 1) ? -row[term] : row[term];
            /* ICK can multiply in polar form. The residual at angle pi
             * accumulates with each pair, including in the odd term that
             * cancels. Scale by the local binomial and require exact
             * zeros for every unused power above the degree. */
            double tolerance = power <= 2*pairs
                ? 8.0 * DBL_EPSILON * pairs * row[term] : 0.0;
            check_coefficient("real pairs", 2*pairs, power, coefficients, expected, 0, tolerance);
        }
    }
}

int main(void) {
    repeated_roots();
    cubic_permutations();
    shifted_cubics();
    complex_degrees();

    const float real_roots[] = {1.0f, 0.0f, 2.0f, 0.0f, 5.0f, 0.0f};
    const double real_expected[] = {-10, 0, 17, 0, -8, 0, 1, 0};
    check_expansion("real roots", real_roots, 3, real_expected);

    const float complex_roots[] = {1.0f, 2.0f, -3.0f, 0.5f};
    const double complex_expected[] = {-4, -5.5, 2, -2.5, 1, 0};
    check_expansion("complex quadratic", complex_roots, 2, complex_expected);

    /* 33 real pair counts, six cubic orders, every nonzero degree, two examples. */
    const int shifted_cases = max_degree * (max_degree + 1) / 2 - 3;
    const int expected_slots = (33 + 6 + 64 + 2 + shifted_cases) * slots;
    if (checked_slots != expected_slots) {
        fprintf(stderr, "checked %d slots, expected %d\n", checked_slots, expected_slots);
        return 1;
    }
    printf("PASS real pairs, six cubic permutations, every imaginary position and complex degrees 1-64, "
           "%d real and imaginary slots including padding\n", checked_slots);
    return 0;
}
