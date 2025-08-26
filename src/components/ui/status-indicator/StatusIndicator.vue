<script setup>
import { computed } from 'vue';
import { Badge } from '@/components/ui/badge';

const props = defineProps({
  status: {
    type: String,
    required: true,
  },
  size: {
    type: String,
    default: 'default', // 'sm' | 'default' | 'lg'
  },
});

// Status configuration with colors and clean display text
const statusConfig = {
  RECRUITING: {
    variant: 'default',
    label: 'Recruiting',
    description: 'Currently recruiting participants',
  },
  ACTIVE_NOT_RECRUITING: {
    variant: 'secondary',
    label: 'Active',
    description: 'Study is ongoing but not recruiting new participants',
  },
  COMPLETED: {
    variant: 'outline',
    label: 'Completed',
    description: 'Study has been completed',
  },
  TERMINATED: {
    variant: 'destructive',
    label: 'Terminated',
    description: 'Study was terminated early',
  },
  WITHDRAWN: {
    variant: 'destructive',
    label: 'Withdrawn',
    description: 'Study was withdrawn before enrollment',
  },
  SUSPENDED: {
    variant: 'destructive',
    label: 'Suspended',
    description: 'Study has been temporarily suspended',
  },
  NOT_YET_RECRUITING: {
    variant: 'secondary',
    label: 'Pending',
    description: 'Study has not started recruiting yet',
  },
  ENROLLING_BY_INVITATION: {
    variant: 'default',
    label: 'Invitation Only',
    description: 'Enrolling participants by invitation only',
  },
  UNKNOWN: {
    variant: 'secondary',
    label: 'Unknown',
    description: 'Status information not available',
  },
};

// Computed properties
const config = computed(() => {
  const normalizedStatus = props.status?.toUpperCase() || 'UNKNOWN';
  return statusConfig[normalizedStatus] || statusConfig['UNKNOWN'];
});

const sizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'text-xs px-2 py-0.5';
    case 'lg':
      return 'text-sm px-3 py-1.5';
    default:
      return 'text-xs px-2 py-1';
  }
});
</script>

<template>
  <Badge
    :variant="config.variant"
    :class="[sizeClass, 'font-medium']"
    :title="config.description"
  >
    {{ config.label }}
  </Badge>
</template>
