package junitdemo;

import static org.junit.Assert.*;
import org.junit.Test;

public class FactorialTest{

    @Test
    public void testFactorial0() {
        assertEquals(1, Factorial.factorial(0));
    }

    @Test
    public void testFactorial1() {
        assertEquals(1, Factorial.factorial(1));
    }

    @Test
    public void testFactorial7() {
        assertEquals(5040, Factorial.factorial(7));
    }

    @Test
    public void testFactorial11() {
        assertEquals(39916800, Factorial.factorial(11));
    }

    @Test
    public void testFactorial12() {
        assertEquals(479001600, Factorial.factorial(12));
    }

    // Exceptions
    @Test
    public void testFactorialMinus10() {
        try {
            Factorial.factorial(-10);
            fail("Expected IllegalArgumentException");
        } catch (Exception e) {
            assertTrue(e instanceof IllegalArgumentException);
        }
    }

    @Test
    public void testFactorialMinus1() {
        try {
            Factorial.factorial(-1);
            fail("Expected IllegalArgumentException");
        } catch (Exception e) {
            assertTrue(e instanceof IllegalArgumentException);
        }
    }

    @Test
    public void testFactorial13() {
        try {
            Factorial.factorial(13);
            fail("Expected IllegalArgumentException");
        } catch (Exception e) {
            assertTrue(e instanceof IllegalArgumentException);
        }
    }

    @Test
    public void testFactorial58() {
        try {
            Factorial.factorial(58);
            fail("Expected IllegalArgumentException");
        } catch (Exception e) {
            assertTrue(e instanceof IllegalArgumentException);
        }
    }
}
