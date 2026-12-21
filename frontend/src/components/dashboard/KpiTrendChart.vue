<template>
  <div ref="chartHost" class="kpi-chart-host" aria-label="Trend chart"></div>
</template>

<script>
import React from 'react'
import { createRoot } from 'react-dom/client'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Tooltip,
  YAxis,
  ReferenceLine
} from 'recharts'

let chartSeq = 0

function formatTooltipValue(value, format, unit) {
  if (format === 'currency') {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0
    }).format(value || 0)
  }
  if (format === 'percent') {
    return `${value || 0}%`
  }
  const n = value || 0
  if (unit) {
    return `${n} ${n === 1 ? unit : unit + 's'}`
  }
  return String(n)
}

function CustomTooltip({ active, payload, valueLabel, format, unit, accent }) {
  if (!active || !payload || !payload.length) return null
  const item = payload[0]
  const row = item && item.payload ? item.payload : {}
  const formatted = formatTooltipValue(item.value, format, unit)
  return React.createElement(
    'div',
    { className: 'recharts-kpi-tooltip' },
    React.createElement('div', { className: 'recharts-kpi-tooltip-date' }, row.label || row.date),
    React.createElement(
      'div',
      { className: 'recharts-kpi-tooltip-row' },
      React.createElement('span', {
        className: 'recharts-kpi-tooltip-swatch',
        style: { backgroundColor: accent }
      }),
      React.createElement('span', { className: 'recharts-kpi-tooltip-name' }, valueLabel),
      React.createElement('span', { className: 'recharts-kpi-tooltip-val' }, formatted)
    ),
    row.detail
      ? React.createElement('div', { className: 'recharts-kpi-tooltip-detail' }, row.detail)
      : null
  )
}

function buildChartElement(props) {
  const { data, dataKey, variant, color, valueLabel, format, unit, gradientId, domain, curveType } = props

  const tooltipEl = React.createElement(Tooltip, {
    cursor:
      variant === 'bar'
        ? { fill: 'rgba(20, 24, 31, 0.05)' }
        : { stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '2 2' },
    allowEscapeViewBox: { x: true, y: true },
    wrapperStyle: { zIndex: 50, pointerEvents: 'none' },
    content: (tpProps) =>
      React.createElement(CustomTooltip, {
        ...tpProps,
        valueLabel,
        format,
        unit,
        accent: color
      })
  })

  const baselineEl = React.createElement(ReferenceLine, {
    y: 0,
    stroke: '#e1e5eb',
    strokeWidth: 1
  })

  if (variant === 'bar') {
    return React.createElement(
      ResponsiveContainer,
      { width: '100%', height: 58 },
      React.createElement(
        BarChart,
        {
          data,
          margin: { top: 6, right: 2, left: 2, bottom: 2 },
          barCategoryGap: '24%'
        },
        React.createElement(YAxis, { hide: true, domain: domain || [0, 'dataMax + 1'] }),
        baselineEl,
        tooltipEl,
        React.createElement(Bar, {
          dataKey,
          fill: color,
          fillOpacity: 0.86,
          radius: [2, 2, 0, 0],
          maxBarSize: 18,
          isAnimationActive: false
        })
      )
    )
  }

  return React.createElement(
    ResponsiveContainer,
    { width: '100%', height: 58 },
    React.createElement(
      AreaChart,
      {
        data,
        margin: { top: 6, right: 3, left: 3, bottom: 2 }
      },
      React.createElement(
        'defs',
        null,
        React.createElement(
          'linearGradient',
          { id: gradientId, x1: '0', y1: '0', x2: '0', y2: '1' },
          React.createElement('stop', { offset: '0%', stopColor: color, stopOpacity: 0.24 }),
          React.createElement('stop', { offset: '100%', stopColor: color, stopOpacity: 0.02 })
        )
      ),
      React.createElement(YAxis, { hide: true, domain: domain || [0, 'auto'] }),
      baselineEl,
      tooltipEl,
      React.createElement(Area, {
        type: curveType || 'monotone',
        dataKey,
        stroke: color,
        strokeWidth: 2,
        fill: `url(#${gradientId})`,
        fillOpacity: 1,
        dot: false,
        activeDot: { r: 3.5, fill: color, stroke: '#ffffff', strokeWidth: 1.5 },
        isAnimationActive: false
      })
    )
  )
}

export default {
  name: 'KpiTrendChart',
  props: {
    data: {
      type: Array,
      default: () => []
    },
    dataKey: {
      type: String,
      required: true
    },
    variant: {
      type: String,
      default: 'area'
    },
    curveType: {
      type: String,
      default: 'monotone'
    },
    color: {
      type: String,
      default: '#d97706'
    },
    valueLabel: {
      type: String,
      default: 'Value'
    },
    format: {
      type: String,
      default: 'number'
    },
    unit: {
      type: String,
      default: ''
    },
    domain: {
      type: Array,
      default: null
    }
  },
  data() {
    chartSeq += 1
    return {
      gradientId: `kpi-grad-${chartSeq}`
    }
  },
  watch: {
    data: {
      deep: true,
      handler() {
        this.renderChart()
      }
    },
    dataKey() {
      this.renderChart()
    },
    color() {
      this.renderChart()
    },
    variant() {
      this.renderChart()
    }
  },
  mounted() {
    if (this.$refs.chartHost) {
      this.reactRoot = createRoot(this.$refs.chartHost)
      this.renderChart()
    }
  },
  beforeDestroy() {
    if (this.reactRoot) {
      this.reactRoot.unmount()
      this.reactRoot = null
    }
  },
  methods: {
    renderChart() {
      if (!this.reactRoot) return
      const el = buildChartElement({
        data: this.data || [],
        dataKey: this.dataKey,
        variant: this.variant,
        curveType: this.curveType,
        color: this.color,
        valueLabel: this.valueLabel,
        format: this.format,
        unit: this.unit,
        gradientId: this.gradientId,
        domain: this.domain
      })
      this.reactRoot.render(el)
    }
  }
}
</script>
