/**
 * Viewport Intersection Observer Utility
 * Tracks which table rows are currently visible in the viewport
 * and provides callbacks for visibility changes
 */

export class ViewportObserver {
  constructor(options = {}) {
    this.options = {
      root: null, // Use viewport as root
      rootMargin: '50px', // Trigger slightly before/after entering viewport
      threshold: 0.1, // Trigger when 10% of element is visible
      ...options,
    };

    this.observer = null;
    this.visibleElements = new Set();
    this.callbacks = new Map();
    this.elementData = new Map(); // Store additional data for each element

    this.init();
  }

  /**
   * Initialize the Intersection Observer
   */
  init() {
    if (!('IntersectionObserver' in window)) {
      console.warn(
        'IntersectionObserver not supported, falling back to scroll events'
      );
      this.fallbackToScrollEvents();
      return;
    }

    this.observer = new IntersectionObserver(
      this.handleIntersection.bind(this),
      this.options
    );
  }

  /**
   * Handle intersection changes
   * @param {IntersectionObserverEntry[]} entries
   */
  handleIntersection(entries) {
    const visibilityChanges = {
      visible: [],
      hidden: [],
    };

    entries.forEach((entry) => {
      const element = entry.target;
      const elementId = this.getElementId(element);
      const data = this.elementData.get(elementId);

      if (entry.isIntersecting) {
        // Element became visible
        if (!this.visibleElements.has(elementId)) {
          this.visibleElements.add(elementId);
          visibilityChanges.visible.push({
            element,
            elementId,
            data,
            intersectionRatio: entry.intersectionRatio,
          });
        }
      } else {
        // Element became hidden
        if (this.visibleElements.has(elementId)) {
          this.visibleElements.delete(elementId);
          visibilityChanges.hidden.push({
            element,
            elementId,
            data,
            intersectionRatio: entry.intersectionRatio,
          });
        }
      }
    });

    // Trigger callbacks if there are visibility changes
    if (
      visibilityChanges.visible.length > 0 ||
      visibilityChanges.hidden.length > 0
    ) {
      this.triggerCallbacks(visibilityChanges);
    }
  }

  /**
   * Observe an element for viewport visibility
   * @param {HTMLElement} element - Element to observe
   * @param {Object} data - Additional data to associate with the element
   */
  observe(element, data = {}) {
    if (!element) return;

    const elementId = this.getElementId(element);
    this.elementData.set(elementId, data);

    if (this.observer) {
      this.observer.observe(element);
    } else {
      // Fallback for browsers without IntersectionObserver
      this.fallbackObserve(element);
    }
  }

  /**
   * Stop observing an element
   * @param {HTMLElement} element - Element to stop observing
   */
  unobserve(element) {
    if (!element) return;

    const elementId = this.getElementId(element);
    this.elementData.delete(elementId);
    this.visibleElements.delete(elementId);

    if (this.observer) {
      this.observer.unobserve(element);
    }
  }

  /**
   * Observe multiple elements at once
   * @param {Array} elements - Array of {element, data} objects
   */
  observeMultiple(elements) {
    elements.forEach(({ element, data }) => {
      this.observe(element, data);
    });
  }

  /**
   * Stop observing all elements
   */
  disconnect() {
    if (this.observer) {
      this.observer.disconnect();
    }
    this.visibleElements.clear();
    this.elementData.clear();
    this.callbacks.clear();
  }

  /**
   * Add a callback for visibility changes
   * @param {string} callbackId - Unique identifier for the callback
   * @param {Function} callback - Function to call when visibility changes
   */
  addCallback(callbackId, callback) {
    this.callbacks.set(callbackId, callback);
  }

  /**
   * Remove a callback
   * @param {string} callbackId - Callback identifier to remove
   */
  removeCallback(callbackId) {
    this.callbacks.delete(callbackId);
  }

  /**
   * Get currently visible elements
   * @returns {Array} Array of visible element data
   */
  getVisibleElements() {
    return Array.from(this.visibleElements).map((elementId) => {
      return {
        elementId,
        data: this.elementData.get(elementId),
      };
    });
  }

  /**
   * Get visible elements filtered by data property
   * @param {string} property - Property name to filter by
   * @param {*} value - Value to match
   * @returns {Array} Filtered visible elements
   */
  getVisibleElementsByData(property, value) {
    return this.getVisibleElements().filter(
      (item) => item.data && item.data[property] === value
    );
  }

  /**
   * Check if a specific element is currently visible
   * @param {HTMLElement|string} elementOrId - Element or element ID
   * @returns {boolean} True if element is visible
   */
  isVisible(elementOrId) {
    const elementId =
      typeof elementOrId === 'string'
        ? elementOrId
        : this.getElementId(elementOrId);
    return this.visibleElements.has(elementId);
  }

  /**
   * Get unique identifier for an element
   * @param {HTMLElement} element
   * @returns {string} Unique element identifier
   */
  getElementId(element) {
    // Use existing ID if available
    if (element.id) return element.id;

    // Use data attribute if available
    if (element.dataset.observerId) return element.dataset.observerId;

    // Generate unique ID based on element position and content
    const rect = element.getBoundingClientRect();
    const content = element.textContent?.substring(0, 50) || '';
    return `obs_${rect.top}_${rect.left}_${content.replace(/\s+/g, '_')}`;
  }

  /**
   * Trigger all registered callbacks
   * @param {Object} visibilityChanges - Object with visible and hidden arrays
   */
  triggerCallbacks(visibilityChanges) {
    this.callbacks.forEach((callback) => {
      try {
        callback(visibilityChanges);
      } catch (error) {
        console.error('Error in viewport observer callback:', error);
      }
    });
  }

  /**
   * Fallback implementation for browsers without IntersectionObserver
   */
  fallbackToScrollEvents() {
    console.warn('Using scroll event fallback for viewport detection');

    let ticking = false;

    const checkVisibility = () => {
      const visibilityChanges = { visible: [], hidden: [] };

      this.elementData.forEach((data, elementId) => {
        const element = document.querySelector(
          `[data-observer-id="${elementId}"]`
        );
        if (!element) return;

        const isCurrentlyVisible = this.isElementInViewport(element);
        const wasVisible = this.visibleElements.has(elementId);

        if (isCurrentlyVisible && !wasVisible) {
          this.visibleElements.add(elementId);
          visibilityChanges.visible.push({ element, elementId, data });
        } else if (!isCurrentlyVisible && wasVisible) {
          this.visibleElements.delete(elementId);
          visibilityChanges.hidden.push({ element, elementId, data });
        }
      });

      if (
        visibilityChanges.visible.length > 0 ||
        visibilityChanges.hidden.length > 0
      ) {
        this.triggerCallbacks(visibilityChanges);
      }

      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        requestAnimationFrame(checkVisibility);
        ticking = true;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }

  /**
   * Fallback method to observe elements without IntersectionObserver
   * @param {HTMLElement} element
   */
  fallbackObserve(element) {
    const elementId = this.getElementId(element);
    element.dataset.observerId = elementId;
  }

  /**
   * Check if element is in viewport (fallback method)
   * @param {HTMLElement} element
   * @returns {boolean} True if element is in viewport
   */
  isElementInViewport(element) {
    const rect = element.getBoundingClientRect();
    const windowHeight =
      window.innerHeight || document.documentElement.clientHeight;
    const windowWidth =
      window.innerWidth || document.documentElement.clientWidth;

    return (
      rect.top >= -50 && // 50px margin
      rect.left >= 0 &&
      rect.bottom <= windowHeight + 50 && // 50px margin
      rect.right <= windowWidth
    );
  }

  /**
   * Update the root margin for the observer
   * @param {string} rootMargin - New root margin value
   */
  updateRootMargin(rootMargin) {
    this.options.rootMargin = rootMargin;
    if (this.observer) {
      this.disconnect();
      this.init();
      // Re-observe all elements
      this.elementData.forEach((data, elementId) => {
        const element = document.querySelector(
          `[data-observer-id="${elementId}"]`
        );
        if (element) {
          this.observe(element, data);
        }
      });
    }
  }

  /**
   * Get statistics about observed elements
   * @returns {Object} Statistics object
   */
  getStats() {
    return {
      totalObserved: this.elementData.size,
      currentlyVisible: this.visibleElements.size,
      callbacksRegistered: this.callbacks.size,
      supportsIntersectionObserver: !!this.observer,
    };
  }
}

// Create a default instance for easy use
export const defaultViewportObserver = new ViewportObserver();

// Export utility functions
export const createViewportObserver = (options) =>
  new ViewportObserver(options);

export default ViewportObserver;
