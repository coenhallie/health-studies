<script setup>
import { ref, onMounted, onUnmounted, computed, nextTick } from 'vue';

// Import shadcn-vue components
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { StatusIndicator } from '@/components/ui/status-indicator';

// Import pharmaceutical companies data
import { getCompanyByName, pharmaCompanies } from '@/data/pharma-companies.js';

// Import comprehensive ticker resolution service
import {
  tickerResolver,
  tickerUtils,
} from '@/services/tickerResolutionService.js';

// Import API test utility for debugging
import { testAPIs } from '@/utils/apiTest.js';

// Import viewport-based data fetching system
import { ViewportDataFetcher } from '@/services/viewportDataFetcher.js';

// Reactive data
const clinicalTrials = ref([]);
const loading = ref(false);
const error = ref(null);
const searchQuery = ref('');
const selectedPhase = ref('all');
const selectedStatus = ref('all');

// Pagination and viewport loading
const currentPage = ref(1);
const itemsPerPage = ref(20); // Show 20 items per page initially
const totalItems = ref(0);
const hasMoreData = ref(false); // Start with false, will be set based on data
const loadingMore = ref(false);

// Company information cache for enhanced ticker resolution
const companyInfoCache = ref(new Map());
const loadingCompanyInfo = ref(new Set());

// Viewport-based data fetching
const viewportDataFetcher = ref(null);
const viewportFetchStats = ref({
  pendingFetches: 0,
  activeFetches: 0,
  cachedData: 0,
  retryQueue: 0,
});

// Modal state
const isModalOpen = ref(false);
const selectedTrial = ref(null);

// API configuration
const API_BASE_URL = 'https://beta-ut.clinicaltrials.gov/api/v2/studies';

// Fetch clinical trials data with pagination support
const fetchClinicalTrials = async (
  query = '',
  phase = 'all',
  status = 'all',
  append = false
) => {
  if (!append) {
    loading.value = true;
    currentPage.value = 1;
  } else {
    loadingMore.value = true;
  }
  error.value = null;

  try {
    // Use smaller page size to reduce initial load and rate limit pressure
    const pageSize = itemsPerPage.value;

    let url = `${API_BASE_URL}?format=json&countTotal=true&pageSize=${pageSize}`;

    // Note: ClinicalTrials.gov API doesn't support traditional pagination
    // We'll use a different approach - fetch larger batches and implement client-side pagination
    if (append) {
      // Increase page size to get more results, then slice client-side
      const newPageSize = pageSize * (currentPage.value + 1);
      url = `${API_BASE_URL}?format=json&countTotal=true&pageSize=${newPageSize}`;
    }

    // Add search term using query.term
    if (query && query.trim()) {
      url += `&query.term=${encodeURIComponent(query.trim())}`;
    }

    // Add phase filtering using query.term with exact matching syntax
    if (phase && phase !== 'all') {
      const currentQuery = url.includes('query.term=')
        ? decodeURIComponent(url.split('query.term=')[1].split('&')[0])
        : '';
      // Use quotes for exact phrase matching to prevent partial matches
      const phaseQuery = currentQuery
        ? `${currentQuery} AND "${phase}"`
        : `"${phase}"`;
      url =
        url.replace(/&query\.term=[^&]*/, '') +
        `&query.term=${encodeURIComponent(phaseQuery)}`;
    }

    // Add status filtering using proper filter parameter
    if (status && status !== 'all') {
      url += `&filter.overallStatus=${encodeURIComponent(status)}`;
    }

    console.log('API URL:', url);

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    const studies = data.studies || [];

    // Update data
    if (append) {
      // Since we're fetching larger batches, slice to get only the new portion
      const previousLength = clinicalTrials.value.length;
      const newStudies = studies.slice(previousLength);

      if (newStudies.length > 0) {
        clinicalTrials.value = [...clinicalTrials.value, ...newStudies];
        currentPage.value += 1;
      }
    } else {
      clinicalTrials.value = studies;
      currentPage.value = 1;
    }

    totalItems.value = data.totalCount || studies.length;

    // Check if there's more data available
    const currentTotal = clinicalTrials.value.length;
    hasMoreData.value = currentTotal < totalItems.value;

    // Set up viewport observations after data is loaded
    await nextTick();
    if (!append) {
      cleanupViewportObservations(); // Clean up previous observations only on fresh load
    }
    await observeTableRows(); // Set up new observations

    console.log(
      `📊 Loaded ${studies.length} trials (${currentTotal} total), available: ${totalItems.value}, hasMore: ${hasMoreData.value}`
    );
    console.log('🔍 Viewport-based company data fetching is now active');
  } catch (err) {
    error.value = err.message;
    console.error('Error fetching clinical trials:', err);
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
};
// Filter options
const phaseOptions = [
  { value: 'all', label: 'All Phases' },
  { value: 'Phase 1', label: 'Phase 1' },
  { value: 'Phase 2', label: 'Phase 2' },
  { value: 'Phase 3', label: 'Phase 3' },
  { value: 'Phase 4', label: 'Phase 4' },
  { value: 'Early Phase 1', label: 'Early Phase 1' },
];

const statusOptions = [
  { value: 'all', label: 'All Statuses' },
  { value: 'RECRUITING', label: 'Recruiting' },
  { value: 'ACTIVE_NOT_RECRUITING', label: 'Active, Not Recruiting' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'TERMINATED', label: 'Terminated' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

// Search handler
const handleSearch = () => {
  // Reset pagination for new search
  currentPage.value = 1;
  hasMoreData.value = false;

  fetchClinicalTrials(
    searchQuery.value,
    selectedPhase.value,
    selectedStatus.value,
    false // append = false for new search
  );
};

// Helper function for badge variants
const getPhaseVariant = (phase) => {
  switch (phase) {
    case 'Phase 1':
      return 'secondary';
    case 'Phase 2':
      return 'default';
    case 'Phase 3':
      return 'outline';
    case 'Phase 4':
      return 'destructive';
    default:
      return 'secondary';
  }
};

// Initialize viewport data fetcher
const initializeViewportDataFetcher = () => {
  viewportDataFetcher.value = new ViewportDataFetcher({
    scrollDebounceDelay: 500,
    batchSize: 3, // Reduced batch size to avoid rate limits
    batchDelay: 200, // Increased delay between batches
    maxRetries: 3,
    baseRetryDelay: 2000, // Increased base retry delay
  });

  // Add callback for successful fetches
  viewportDataFetcher.value.addCallback('appCallback', (event) => {
    if (event.eventType === 'fetchSuccess') {
      const { companyData, fetchedData } = event;
      const cacheKey = companyData.sponsorName?.toLowerCase().trim();

      if (cacheKey && fetchedData) {
        // Update the existing cache with viewport-fetched data
        companyInfoCache.value.set(cacheKey, fetchedData);
        console.log(
          `✅ Viewport fetch successful for: ${companyData.sponsorName}`
        );
      }
    } else if (event.eventType === 'fetchError') {
      console.warn(
        `❌ Viewport fetch failed for: ${event.companyData.sponsorName}`,
        event.error
      );
    }

    // Update stats
    updateViewportFetchStats();
  });

  // Setup infinite scroll
  setupInfiniteScroll();
};

// Update viewport fetch statistics
const updateViewportFetchStats = () => {
  if (viewportDataFetcher.value) {
    viewportFetchStats.value = viewportDataFetcher.value.getStats();
  }
};

// Enhanced helper function to get company information by sponsor name with caching
const getCompanyInfo = async (sponsorName) => {
  if (!sponsorName) return null;

  const cacheKey = sponsorName.toLowerCase().trim();

  // Check cache first
  if (companyInfoCache.value.has(cacheKey)) {
    return companyInfoCache.value.get(cacheKey);
  }

  // Check if viewport data fetcher has this data
  if (viewportDataFetcher.value) {
    const viewportData = viewportDataFetcher.value.getCachedData(cacheKey);
    if (viewportData) {
      companyInfoCache.value.set(cacheKey, viewportData);
      return viewportData;
    }
  }

  // Prevent duplicate requests
  if (loadingCompanyInfo.value.has(cacheKey)) {
    return null;
  }

  loadingCompanyInfo.value.add(cacheKey);

  try {
    // Try the new comprehensive ticker resolver first
    const resolvedCompany = await tickerResolver.resolveCompanyTicker(
      sponsorName
    );
    if (resolvedCompany) {
      companyInfoCache.value.set(cacheKey, resolvedCompany);
      return resolvedCompany;
    }

    // Fallback to original method
    const fallbackCompany = getCompanyByName(sponsorName);
    if (fallbackCompany) {
      // Enrich with additional data
      const enrichedCompany = tickerResolver.enrichCompanyData(fallbackCompany);
      companyInfoCache.value.set(cacheKey, enrichedCompany);
      return enrichedCompany;
    }

    // Cache null result to prevent repeated lookups
    companyInfoCache.value.set(cacheKey, null);
    return null;
  } finally {
    loadingCompanyInfo.value.delete(cacheKey);
  }
};

// Synchronous version for template use
const getCachedCompanyInfo = (sponsorName) => {
  if (!sponsorName) return null;
  const cacheKey = sponsorName.toLowerCase().trim();
  return companyInfoCache.value.get(cacheKey) || null;
};

// Load more clinical trials when scrolling near bottom
const loadMoreTrials = async () => {
  if (loadingMore.value || !hasMoreData.value || loading.value) return;

  console.log('🔄 Loading more trials...');
  await fetchClinicalTrials(
    searchQuery.value,
    selectedPhase.value,
    selectedStatus.value,
    true // append = true
  );
};

// Setup infinite scroll functionality
const setupInfiniteScroll = () => {
  let isScrolling = false;

  const handleScroll = () => {
    if (isScrolling) return; // Prevent multiple simultaneous calls

    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const windowHeight = window.innerHeight;
    const documentHeight = document.documentElement.scrollHeight;

    // Trigger load more when user is 300px from bottom
    const threshold = 300;
    const distanceFromBottom = documentHeight - (scrollTop + windowHeight);

    if (
      distanceFromBottom < threshold &&
      hasMoreData.value &&
      !loadingMore.value &&
      !loading.value
    ) {
      isScrolling = true;
      loadMoreTrials().finally(() => {
        // Reset flag after a delay to prevent rapid successive calls
        setTimeout(() => {
          isScrolling = false;
        }, 1000);
      });
    }
  };

  // Add scroll event listener with throttling
  let ticking = false;
  const throttledScroll = () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        handleScroll();
        ticking = false;
      });
      ticking = true;
    }
  };

  window.addEventListener('scroll', throttledScroll);

  // Store cleanup function
  setupInfiniteScroll.cleanup = () => {
    window.removeEventListener('scroll', throttledScroll);
  };

  console.log('🔄 Infinite scroll enabled for loading more clinical trials');
};

// Observe table rows for viewport-based data fetching
const observeTableRows = async () => {
  if (!viewportDataFetcher.value) return;

  await nextTick(); // Wait for DOM updates

  // Find all table rows
  const tableRows = document.querySelectorAll('tbody tr[data-trial-id]');

  tableRows.forEach((row) => {
    const trialId = row.dataset.trialId;
    const sponsorName = row.dataset.sponsorName;

    if (sponsorName && trialId) {
      // Create company data object for the viewport fetcher
      const companyData = {
        id: `${trialId}_${sponsorName}`,
        companyId: sponsorName.toLowerCase().trim(),
        companyName: sponsorName,
        sponsorName: sponsorName,
        trialId: trialId,
      };

      // Observe this row for viewport changes
      viewportDataFetcher.value.observeCompanyRow(row, companyData);
    }
  });

  console.log(
    `🔍 Observing ${tableRows.length} table rows for viewport-based data fetching`
  );
  updateViewportFetchStats();
};

// Clean up viewport observations
const cleanupViewportObservations = () => {
  if (!viewportDataFetcher.value) return;

  const tableRows = document.querySelectorAll('tbody tr[data-trial-id]');
  tableRows.forEach((row) => {
    viewportDataFetcher.value.unobserveCompanyRow(row);
  });
};

// Enhanced helper function to format stock ticker display with exchange info
const formatStockTicker = (company) => {
  if (!company) return null;

  // Use the enhanced ticker display if available
  if (company.tickerDisplay) {
    return company.tickerDisplay;
  }

  // Fallback to original format
  return `${company.ticker} (${company.exchange})`;
};

// Helper function to get risk level styling
const getRiskLevelStyling = (company) => {
  if (!company || !company.riskLevel) return 'bg-blue-50 text-blue-700';

  switch (company.riskLevel) {
    case 'High':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Medium':
      return 'bg-yellow-50 text-yellow-700 border-yellow-200';
    case 'Low':
      return 'bg-green-50 text-green-700 border-green-200';
    default:
      return 'bg-blue-50 text-blue-700 border-blue-200';
  }
};

// Helper function to check if company is a penny stock
const isPennyStock = (company) => {
  if (!company) return false;
  return company.isPennyStock || tickerResolver.isPennyStock(company);
};

// Modal functions
const openTrialModal = (trial) => {
  selectedTrial.value = trial;
  isModalOpen.value = true;
};

const closeTrialModal = () => {
  isModalOpen.value = false;
  selectedTrial.value = null;
};

// Computed property to sort trials by start date (latest first)
const sortedClinicalTrials = computed(() => {
  return [...clinicalTrials.value].sort((a, b) => {
    const dateA = a.protocolSection.statusModule?.startDateStruct?.date;
    const dateB = b.protocolSection.statusModule?.startDateStruct?.date;

    // Handle cases where date might be missing
    if (!dateA && !dateB) return 0;
    if (!dateA) return 1; // Put trials without dates at the end
    if (!dateB) return -1;

    // Convert dates to Date objects for comparison
    const parsedDateA = new Date(dateA);
    const parsedDateB = new Date(dateB);

    // Sort in descending order (latest first)
    return parsedDateB - parsedDateA;
  });
});

// Cleanup function for component unmount
const cleanup = () => {
  if (setupInfiniteScroll.cleanup) {
    setupInfiniteScroll.cleanup();
  }
  cleanupViewportObservations();
};

// Load initial data
onMounted(() => {
  // Initialize viewport data fetcher
  initializeViewportDataFetcher();

  fetchClinicalTrials();

  // Make API test functions available globally for debugging
  if (typeof window !== 'undefined') {
    window.testAPIs = testAPIs;
    window.viewportDataFetcher = viewportDataFetcher.value;
    window.getViewportStats = () => viewportFetchStats.value;
    console.log('🧪 API test functions available: window.testAPIs()');
    console.log(
      '🔍 Viewport data fetcher available: window.viewportDataFetcher'
    );
    console.log('📊 Viewport stats available: window.getViewportStats()');
  }
});

// Cleanup on unmount
onUnmounted(() => {
  cleanup();
});
</script>

<template>
  <div class="min-h-screen bg-background">
    <!-- Header -->
    <header class="border-b bg-card">
      <div class="container mx-auto px-4 py-6">
        <div class="flex justify-between items-center">
          <div>
            <h1 class="text-3xl font-bold text-foreground">
              Clinical Trials Monitor
            </h1>
            <p class="mt-1 text-sm text-muted-foreground">
              Track clinical trials from health sector companies
            </p>
          </div>
          <div class="text-sm text-muted-foreground">
            Powered by ClinicalTrials.gov
          </div>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="container mx-auto px-4 py-8">
      <!-- Search and Filters -->
      <Card class="mb-8">
        <CardHeader>
          <CardTitle>Search & Filter Clinical Trials</CardTitle>
          <CardDescription>
            Find clinical trials by condition, drug, company, or filter by phase
            and status
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <!-- Search Input -->
            <div class="md:col-span-2">
              <Label for="search">Search Trials</Label>
              <Input
                id="search"
                v-model="searchQuery"
                type="text"
                placeholder="Search by condition, drug, or company..."
                @keyup.enter="handleSearch"
                class="mt-1"
              />
            </div>

            <!-- Phase Filter -->
            <div>
              <Label for="phase">Phase</Label>
              <Select v-model="selectedPhase" class="mt-1">
                <SelectTrigger>
                  <SelectValue placeholder="All Phases" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in phaseOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <!-- Status Filter -->
            <div>
              <Label for="status">Status</Label>
              <Select v-model="selectedStatus" class="mt-1">
                <SelectTrigger>
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in statusOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <!-- Search Button -->
          <Button
            @click="handleSearch"
            :disabled="loading"
            class="w-full md:w-auto"
          >
            {{ loading ? 'Searching...' : 'Search Trials' }}
          </Button>
        </CardContent>
      </Card>

      <!-- Results Summary -->
      <div class="mb-6">
        <p class="text-muted-foreground">
          {{ sortedClinicalTrials.length }} clinical trials found
          <span v-if="totalItems > sortedClinicalTrials.length">
            of {{ totalItems }} total
          </span>
          (sorted by start date, latest first)
          <span class="ml-2 text-blue-600">
            • Company data loads automatically as you scroll
          </span>
          <span v-if="hasMoreData" class="ml-2 text-green-600">
            • Scroll down to load more trials
          </span>
        </p>
      </div>

      <!-- Viewport Data Fetcher Debug Panel -->
      <div
        v-if="
          viewportFetchStats.pendingFetches > 0 ||
          viewportFetchStats.activeFetches > 0
        "
        class="mb-6"
      >
        <Card class="bg-blue-50 border-blue-200">
          <CardContent class="pt-4">
            <div class="flex items-center gap-2 mb-2">
              <span class="text-lg">🔍</span>
              <span class="font-semibold text-blue-800"
                >Viewport Data Fetcher</span
              >
            </div>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <span class="text-blue-600">Pending:</span>
                <span class="font-mono ml-1">{{
                  viewportFetchStats.pendingFetches
                }}</span>
              </div>
              <div>
                <span class="text-blue-600">Active:</span>
                <span class="font-mono ml-1">{{
                  viewportFetchStats.activeFetches
                }}</span>
              </div>
              <div>
                <span class="text-blue-600">Cached:</span>
                <span class="font-mono ml-1">{{
                  viewportFetchStats.cachedData
                }}</span>
              </div>
              <div>
                <span class="text-blue-600">Retrying:</span>
                <span class="font-mono ml-1">{{
                  viewportFetchStats.retryQueue
                }}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="flex items-center justify-center py-12">
        <div
          class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"
        ></div>
        <p class="ml-4 text-muted-foreground">Loading clinical trials...</p>
      </div>

      <!-- Error State -->
      <div
        v-else-if="error"
        class="bg-destructive/10 border border-destructive/20 rounded-lg p-6 mb-8"
      >
        <div class="flex items-start">
          <div class="flex-shrink-0">
            <svg
              class="h-5 w-5 text-destructive"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clip-rule="evenodd"
              />
            </svg>
          </div>
          <div class="ml-3">
            <h3 class="text-sm font-medium text-destructive">
              Error loading trials
            </h3>
            <p class="mt-2 text-sm text-destructive/80">{{ error }}</p>
          </div>
        </div>
      </div>

      <!-- Clinical Trials Table -->
      <div
        v-else-if="sortedClinicalTrials.length > 0"
        class="rounded-md border overflow-x-auto"
      >
        <Table class="w-full table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead class="w-[22%]">Trial Details</TableHead>
              <TableHead class="w-[20%]">Sponsor & Stock Info</TableHead>
              <TableHead class="w-[13%]">Status & Type</TableHead>
              <TableHead class="w-[8%]">Enrollment</TableHead>
              <TableHead class="w-[15%]">Condition</TableHead>
              <TableHead class="w-[12%]">Timeline</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="trial in sortedClinicalTrials"
              :key="trial.protocolSection.identificationModule.nctId"
              :data-trial-id="trial.protocolSection.identificationModule.nctId"
              :data-sponsor-name="
                trial.protocolSection.sponsorCollaboratorsModule?.leadSponsor
                  ?.name
              "
              @click="openTrialModal(trial)"
              class="cursor-pointer hover:bg-muted/50"
            >
              <!-- Trial Details -->
              <TableCell class="break-words">
                <div class="space-y-1">
                  <div
                    class="font-medium text-sm leading-tight truncate"
                    :title="
                      trial.protocolSection.identificationModule.briefTitle
                    "
                  >
                    {{ trial.protocolSection.identificationModule.briefTitle }}
                  </div>
                  <div class="text-xs text-muted-foreground">
                    NCT: {{ trial.protocolSection.identificationModule.nctId }}
                  </div>
                </div>
              </TableCell>

              <!-- Sponsor & Stock Info -->
              <TableCell class="break-words">
                <div class="space-y-1">
                  <div
                    class="text-sm font-medium truncate"
                    :title="
                      trial.protocolSection.sponsorCollaboratorsModule
                        ?.leadSponsor?.name
                    "
                  >
                    {{
                      trial.protocolSection.sponsorCollaboratorsModule
                        ?.leadSponsor?.name || 'Not specified'
                    }}
                  </div>

                  <!-- Enhanced Stock Ticker Info -->
                  <div
                    v-if="
                      getCachedCompanyInfo(
                        trial.protocolSection.sponsorCollaboratorsModule
                          ?.leadSponsor?.name
                      )
                    "
                    :class="[
                      'text-xs px-2 py-1 rounded border',
                      getRiskLevelStyling(
                        getCachedCompanyInfo(
                          trial.protocolSection.sponsorCollaboratorsModule
                            ?.leadSponsor?.name
                        )
                      ),
                    ]"
                  >
                    <div class="flex items-center gap-1">
                      <span>
                        {{
                          formatStockTicker(
                            getCachedCompanyInfo(
                              trial.protocolSection.sponsorCollaboratorsModule
                                ?.leadSponsor?.name
                            )
                          )
                        }}
                      </span>
                      <!-- Penny Stock Indicator -->
                      <span
                        v-if="
                          isPennyStock(
                            getCachedCompanyInfo(
                              trial.protocolSection.sponsorCollaboratorsModule
                                ?.leadSponsor?.name
                            )
                          )
                        "
                        class="text-orange-600 font-bold"
                        title="Penny Stock"
                      >
                        💰
                      </span>
                      <!-- Risk Level Indicator -->
                      <span
                        v-if="
                          getCachedCompanyInfo(
                            trial.protocolSection.sponsorCollaboratorsModule
                              ?.leadSponsor?.name
                          )?.riskLevel === 'High'
                        "
                        class="text-red-600"
                        title="High Risk Investment"
                      >
                        ⚠️
                      </span>
                    </div>
                    <!-- Exchange Type Badge -->
                    <div
                      v-if="
                        getCachedCompanyInfo(
                          trial.protocolSection.sponsorCollaboratorsModule
                            ?.leadSponsor?.name
                        )?.exchangeType === 'otc'
                      "
                      class="text-xs mt-1 opacity-75"
                    >
                      OTC Market
                    </div>
                  </div>

                  <div class="flex items-center gap-1">
                    <Badge
                      :variant="
                        getPhaseVariant(
                          trial.protocolSection.designModule?.phases?.[0]
                        )
                      "
                      class="text-xs"
                    >
                      {{
                        trial.protocolSection.designModule?.phases?.[0] || 'N/A'
                      }}
                    </Badge>
                  </div>
                  <div class="text-xs text-muted-foreground">
                    {{
                      trial.protocolSection.sponsorCollaboratorsModule
                        ?.leadSponsor?.class || ''
                    }}
                  </div>
                </div>
              </TableCell>

              <!-- Status & Type -->
              <TableCell class="break-words">
                <div class="space-y-2">
                  <StatusIndicator
                    :status="
                      trial.protocolSection.statusModule?.overallStatus ||
                      'Unknown'
                    "
                    size="sm"
                  />
                  <div class="text-xs text-muted-foreground">
                    {{
                      trial.protocolSection.designModule?.studyType ||
                      'Not specified'
                    }}
                  </div>
                </div>
              </TableCell>

              <!-- Enrollment -->
              <TableCell class="text-center">
                <div class="text-sm font-medium">
                  {{
                    trial.protocolSection.designModule?.enrollmentInfo?.count ||
                    'N/A'
                  }}
                </div>
                <div class="text-xs text-muted-foreground">participants</div>
              </TableCell>

              <!-- Primary Condition -->
              <TableCell class="break-words">
                <div
                  class="text-sm truncate"
                  :title="
                    trial.protocolSection.conditionsModule?.conditions?.[0]
                  "
                >
                  {{
                    trial.protocolSection.conditionsModule?.conditions?.[0] ||
                    'Not specified'
                  }}
                </div>
                <div
                  v-if="
                    trial.protocolSection.conditionsModule?.conditions?.length >
                    1
                  "
                  class="text-xs text-muted-foreground"
                >
                  +{{
                    trial.protocolSection.conditionsModule.conditions.length - 1
                  }}
                  more
                </div>
              </TableCell>

              <!-- Timeline -->
              <TableCell class="break-words">
                <div class="space-y-1">
                  <div class="text-xs text-muted-foreground">
                    <span class="font-medium">Start:</span>
                    {{
                      trial.protocolSection.statusModule?.startDateStruct
                        ?.date || 'Not specified'
                    }}
                  </div>
                  <div class="text-xs text-muted-foreground">
                    <span class="font-medium">End:</span>
                    {{
                      trial.protocolSection.statusModule
                        ?.primaryCompletionDateStruct?.date ||
                      trial.protocolSection.statusModule?.completionDateStruct
                        ?.date ||
                      'Not specified'
                    }}
                  </div>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <!-- Loading More Indicator -->
      <div v-if="loadingMore" class="flex items-center justify-center py-8">
        <div
          class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"
        ></div>
        <p class="ml-4 text-muted-foreground">Loading more trials...</p>
      </div>

      <!-- End of Results Indicator -->
      <div
        v-else-if="!hasMoreData && sortedClinicalTrials.length > 0"
        class="text-center py-8"
      >
        <p class="text-muted-foreground">
          You've reached the end of the results ({{
            sortedClinicalTrials.length
          }}
          trials total)
        </p>
      </div>

      <!-- No Results -->
      <div v-else class="text-center py-12">
        <div class="mx-auto h-12 w-12 text-muted-foreground">
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
        </div>
        <h3 class="mt-2 text-sm font-medium">No clinical trials found</h3>
        <p class="mt-1 text-sm text-muted-foreground">
          Try adjusting your search criteria or filters.
        </p>
      </div>
    </main>

    <!-- Trial Details Modal -->
    <Dialog v-model:open="isModalOpen">
      <DialogContent class="max-w-12 max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {{ selectedTrial?.protocolSection.identificationModule.briefTitle }}
          </DialogTitle>
          <DialogDescription>
            NCT ID:
            {{ selectedTrial?.protocolSection.identificationModule.nctId }}
          </DialogDescription>
        </DialogHeader>

        <div v-if="selectedTrial" class="space-y-6">
          <!-- Basic Information -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle class="text-lg">Study Information</CardTitle>
              </CardHeader>
              <CardContent class="space-y-3">
                <div>
                  <Label class="font-semibold">Official Title:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.identificationModule
                        .officialTitle || 'Not specified'
                    }}
                  </p>
                </div>
                <div>
                  <Label class="font-semibold">Brief Summary:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.descriptionModule
                        ?.briefSummary || 'No summary available'
                    }}
                  </p>
                </div>
                <div>
                  <Label class="font-semibold">Detailed Description:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.descriptionModule
                        ?.detailedDescription ||
                      'No detailed description available'
                    }}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle class="text-lg">Study Details</CardTitle>
              </CardHeader>
              <CardContent class="space-y-3">
                <div>
                  <Label class="font-semibold">Lead Sponsor:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.sponsorCollaboratorsModule
                        ?.leadSponsor?.name || 'Not specified'
                    }}
                  </p>

                  <!-- Stock Ticker Info in Modal -->
                  <div
                    v-if="
                      getCompanyInfo(
                        selectedTrial.protocolSection.sponsorCollaboratorsModule
                          ?.leadSponsor?.name
                      )?.ticker
                    "
                    class="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg"
                  >
                    <div class="flex items-center gap-2 mb-2">
                      <span class="text-lg">📈</span>
                      <span class="font-semibold text-blue-800"
                        >Stock Information</span
                      >
                    </div>
                    <div class="space-y-1 text-sm">
                      <div class="flex justify-between">
                        <span class="text-blue-600">Ticker:</span>
                        <span class="font-mono font-bold">{{
                          getCompanyInfo(
                            selectedTrial.protocolSection
                              .sponsorCollaboratorsModule?.leadSponsor?.name
                          ).ticker
                        }}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-blue-600">Exchange:</span>
                        <span>{{
                          getCompanyInfo(
                            selectedTrial.protocolSection
                              .sponsorCollaboratorsModule?.leadSponsor?.name
                          ).exchange
                        }}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-blue-600">Sector:</span>
                        <span>{{
                          getCompanyInfo(
                            selectedTrial.protocolSection
                              .sponsorCollaboratorsModule?.leadSponsor?.name
                          ).sector
                        }}</span>
                      </div>
                      <div class="mt-2">
                        <span class="text-blue-600">Specialties:</span>
                        <div class="flex flex-wrap gap-1 mt-1">
                          <Badge
                            v-for="specialty in getCompanyInfo(
                              selectedTrial.protocolSection
                                .sponsorCollaboratorsModule?.leadSponsor?.name
                            ).specialties"
                            :key="specialty"
                            variant="secondary"
                            class="text-xs"
                          >
                            {{ specialty }}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div>
                  <Label class="font-semibold">Phase:</Label>
                  <div class="mt-1">
                    <Badge
                      :variant="
                        getPhaseVariant(
                          selectedTrial.protocolSection.designModule
                            ?.phases?.[0]
                        )
                      "
                    >
                      {{
                        selectedTrial.protocolSection.designModule
                          ?.phases?.[0] || 'N/A'
                      }}
                    </Badge>
                  </div>
                </div>
                <div>
                  <Label class="font-semibold">Status:</Label>
                  <div class="mt-2">
                    <StatusIndicator
                      :status="
                        selectedTrial.protocolSection.statusModule
                          ?.overallStatus || 'Unknown'
                      "
                      size="default"
                    />
                  </div>
                </div>
                <div>
                  <Label class="font-semibold">Study Type:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.designModule?.studyType ||
                      'Not specified'
                    }}
                  </p>
                </div>
                <div>
                  <Label class="font-semibold">Enrollment:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.designModule?.enrollmentInfo
                        ?.count || 'Not specified'
                    }}
                    participants
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <!-- Dates and Timeline -->
          <Card>
            <CardHeader>
              <CardTitle class="text-lg">Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label class="font-semibold">Study Start Date:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.statusModule
                        ?.startDateStruct?.date || 'Not specified'
                    }}
                  </p>
                </div>
                <div>
                  <Label class="font-semibold">Primary Completion Date:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.statusModule
                        ?.primaryCompletionDateStruct?.date || 'Not specified'
                    }}
                  </p>
                </div>
                <div>
                  <Label class="font-semibold">Study Completion Date:</Label>
                  <p class="text-sm mt-1">
                    {{
                      selectedTrial.protocolSection.statusModule
                        ?.completionDateStruct?.date || 'Not specified'
                    }}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <!-- Conditions and Interventions -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle class="text-lg">Conditions</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  v-if="
                    selectedTrial.protocolSection.conditionsModule?.conditions
                      ?.length
                  "
                  class="space-y-1"
                >
                  <Badge
                    v-for="condition in selectedTrial.protocolSection
                      .conditionsModule.conditions"
                    :key="condition"
                    variant="outline"
                    class="mr-1 mb-1"
                  >
                    {{ condition }}
                  </Badge>
                </div>
                <p v-else class="text-sm text-muted-foreground">
                  No conditions specified
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle class="text-lg">Interventions</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  v-if="
                    selectedTrial.protocolSection.armsInterventionsModule
                      ?.interventions?.length
                  "
                  class="space-y-2"
                >
                  <div
                    v-for="intervention in selectedTrial.protocolSection
                      .armsInterventionsModule.interventions"
                    :key="intervention.name"
                    class="border-l-2 border-primary/20 pl-3"
                  >
                    <p class="font-medium text-sm">{{ intervention.name }}</p>
                    <p class="text-xs text-muted-foreground">
                      {{ intervention.type }}
                    </p>
                    <p v-if="intervention.description" class="text-xs mt-1">
                      {{ intervention.description }}
                    </p>
                  </div>
                </div>
                <p v-else class="text-sm text-muted-foreground">
                  No interventions specified
                </p>
              </CardContent>
            </Card>
          </div>

          <!-- Contact Information -->
          <Card
            v-if="
              selectedTrial.protocolSection.contactsLocationsModule
                ?.centralContacts?.length
            "
          >
            <CardHeader>
              <CardTitle class="text-lg">Contact Information</CardTitle>
            </CardHeader>
            <CardContent>
              <div class="space-y-3">
                <div
                  v-for="contact in selectedTrial.protocolSection
                    .contactsLocationsModule.centralContacts"
                  :key="contact.name"
                  class="border rounded-lg p-3"
                >
                  <p class="font-medium">{{ contact.name }}</p>
                  <p v-if="contact.role" class="text-sm text-muted-foreground">
                    {{ contact.role }}
                  </p>
                  <p v-if="contact.phone" class="text-sm">
                    Phone: {{ contact.phone }}
                  </p>
                  <p v-if="contact.email" class="text-sm">
                    Email: {{ contact.email }}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </DialogContent>
    </Dialog>
  </div>
</template>
