/**
 * Scroll Event Debouncer Utility
 * Debounces scroll events and triggers callbacks only after the user stops scrolling
 * for a specified delay period (default 500ms)
 */

export class ScrollDebouncer {
  constructor(options = {}) {
    this.options = {
      delay: 500, // Default 500ms delay
      immediate: false, // Whether to trigger on leading edge
      passive: true, // Use passive event listeners
      ...options,
    };

    this.timeoutId = null;
    this.lastScrollTime = 0;
    this.isScrolling = false;
    this.callbacks = new Map();
    this.scrollData = {
      scrollTop: 0,
      scrollLeft: 0,
      scrollHeight: 0,
      clientHeight: 0,
      direction: null,
      velocity: 0,
    };

    this.boundHandleScroll = this.handleScroll.bind(this);
    this.init();
  }

  /**
   * Initialize the scroll debouncer
   */
  init() {
    // Add scroll event listener to window
    window.addEventListener('scroll', this.boundHandleScroll, {
      passive: this.options.passive,
    });

    // Also listen to resize events as they can affect scroll calculations
    window.addEventListener('resize', this.handleResize.bind(this), {
      passive: true,
    });
  }

  /**
   * Handle scroll events
   * @param {Event} event - Scroll event
   */
  handleScroll(event) {
    const now = Date.now();
    const previousScrollTop = this.scrollData.scrollTop;

    // Update scroll data
    this.updateScrollData();

    // Calculate scroll direction and velocity
    this.calculateScrollMetrics(previousScrollTop, now);

    // Mark as scrolling
    if (!this.isScrolling) {
      this.isScrolling = true;
      this.triggerScrollStart();
    }

    // Handle immediate execution (leading edge)
    if (this.options.immediate && !this.timeoutId) {
      this.triggerCallbacks('scroll');
    }

    // Clear existing timeout
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }

    // Set new timeout for debounced execution
    this.timeoutId = setTimeout(() => {
      this.isScrolling = false;
      this.timeoutId = null;

      // Trigger scroll end callbacks
      this.triggerCallbacks('scrollEnd');

      // Update last scroll time
      this.lastScrollTime = now;
    }, this.options.delay);

    // Update last scroll time for velocity calculation
    this.lastScrollTime = now;
  }

  /**
   * Handle resize events
   */
  handleResize() {
    this.updateScrollData();
    this.triggerCallbacks('resize');
  }

  /**
   * Update scroll data with current values
   */
  updateScrollData() {
    const element = document.documentElement || document.body;

    this.scrollData = {
      scrollTop: window.pageYOffset || element.scrollTop,
      scrollLeft: window.pageXOffset || element.scrollLeft,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      direction: this.scrollData.direction,
      velocity: this.scrollData.velocity,
    };
  }

  /**
   * Calculate scroll direction and velocity
   * @param {number} previousScrollTop - Previous scroll position
   * @param {number} currentTime - Current timestamp
   */
  calculateScrollMetrics(previousScrollTop, currentTime) {
    const scrollDiff = this.scrollData.scrollTop - previousScrollTop;
    const timeDiff = currentTime - this.lastScrollTime;

    // Calculate direction
    if (scrollDiff > 0) {
      this.scrollData.direction = 'down';
    } else if (scrollDiff < 0) {
      this.scrollData.direction = 'up';
    }
    // Keep previous direction if no change

    // Calculate velocity (pixels per millisecond)
    if (timeDiff > 0) {
      this.scrollData.velocity = Math.abs(scrollDiff) / timeDiff;
    }
  }

  /**
   * Trigger scroll start callbacks
   */
  triggerScrollStart() {
    this.triggerCallbacks('scrollStart');
  }

  /**
   * Add a callback for scroll events
   * @param {string} callbackId - Unique identifier for the callback
   * @param {Function} callback - Function to call on scroll events
   * @param {Object} options - Callback options
   */
  addCallback(callbackId, callback, options = {}) {
    this.callbacks.set(callbackId, {
      callback,
      options: {
        events: ['scrollEnd'], // Default to scroll end only
        ...options,
      },
    });
  }

  /**
   * Remove a callback
   * @param {string} callbackId - Callback identifier to remove
   */
  removeCallback(callbackId) {
    this.callbacks.delete(callbackId);
  }

  /**
   * Trigger callbacks for a specific event type
   * @param {string} eventType - Type of event (scroll, scrollStart, scrollEnd, resize)
   */
  triggerCallbacks(eventType) {
    this.callbacks.forEach(({ callback, options }, callbackId) => {
      // Check if callback should be triggered for this event type
      if (options.events.includes(eventType)) {
        try {
          callback({
            eventType,
            scrollData: { ...this.scrollData },
            isScrolling: this.isScrolling,
            callbackId,
          });
        } catch (error) {
          console.error(
            `Error in scroll debouncer callback ${callbackId}:`,
            error
          );
        }
      }
    });
  }

  /**
   * Force trigger all callbacks immediately
   */
  flush() {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
      this.isScrolling = false;
      this.triggerCallbacks('scrollEnd');
    }
  }

  /**
   * Cancel pending debounced execution
   */
  cancel() {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
      this.isScrolling = false;
    }
  }

  /**
   * Check if currently scrolling
   * @returns {boolean} True if currently scrolling
   */
  getIsScrolling() {
    return this.isScrolling;
  }

  /**
   * Get current scroll data
   * @returns {Object} Current scroll data
   */
  getScrollData() {
    return { ...this.scrollData };
  }

  /**
   * Get scroll progress as percentage
   * @returns {number} Scroll progress (0-100)
   */
  getScrollProgress() {
    const maxScroll =
      this.scrollData.scrollHeight - this.scrollData.clientHeight;
    if (maxScroll <= 0) return 0;
    return Math.min(100, (this.scrollData.scrollTop / maxScroll) * 100);
  }

  /**
   * Check if scrolled to top
   * @param {number} threshold - Threshold in pixels (default 0)
   * @returns {boolean} True if at top
   */
  isAtTop(threshold = 0) {
    return this.scrollData.scrollTop <= threshold;
  }

  /**
   * Check if scrolled to bottom
   * @param {number} threshold - Threshold in pixels (default 0)
   * @returns {boolean} True if at bottom
   */
  isAtBottom(threshold = 0) {
    const maxScroll =
      this.scrollData.scrollHeight - this.scrollData.clientHeight;
    return this.scrollData.scrollTop >= maxScroll - threshold;
  }

  /**
   * Update debounce delay
   * @param {number} delay - New delay in milliseconds
   */
  setDelay(delay) {
    this.options.delay = delay;
  }

  /**
   * Destroy the scroll debouncer
   */
  destroy() {
    // Cancel pending timeout
    this.cancel();

    // Remove event listeners
    window.removeEventListener('scroll', this.boundHandleScroll);
    window.removeEventListener('resize', this.handleResize);

    // Clear callbacks
    this.callbacks.clear();
  }

  /**
   * Get statistics about the debouncer
   * @returns {Object} Statistics object
   */
  getStats() {
    return {
      isScrolling: this.isScrolling,
      callbacksRegistered: this.callbacks.size,
      currentDelay: this.options.delay,
      scrollProgress: this.getScrollProgress(),
      lastScrollTime: this.lastScrollTime,
      scrollVelocity: this.scrollData.velocity,
      scrollDirection: this.scrollData.direction,
    };
  }
}

/**
 * Simple debounce function for general use
 * @param {Function} func - Function to debounce
 * @param {number} delay - Delay in milliseconds
 * @param {boolean} immediate - Whether to trigger on leading edge
 * @returns {Function} Debounced function
 */
export function debounce(func, delay = 500, immediate = false) {
  let timeoutId;

  return function executedFunction(...args) {
    const later = () => {
      timeoutId = null;
      if (!immediate) func.apply(this, args);
    };

    const callNow = immediate && !timeoutId;

    clearTimeout(timeoutId);
    timeoutId = setTimeout(later, delay);

    if (callNow) func.apply(this, args);
  };
}

/**
 * Throttle function for limiting execution frequency
 * @param {Function} func - Function to throttle
 * @param {number} limit - Time limit in milliseconds
 * @returns {Function} Throttled function
 */
export function throttle(func, limit = 100) {
  let inThrottle;

  return function executedFunction(...args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

// Create a default instance for easy use
export const defaultScrollDebouncer = new ScrollDebouncer();

// Export utility function to create new instances
export const createScrollDebouncer = (options) => new ScrollDebouncer(options);

export default ScrollDebouncer;
