export default function (options) {
  return [
    'getting-started',
    'scene',
    'effects/global-parameters',
    {
      text: options.modelLoaderText,
      collapsible: true,
      children: ['model-loader-component', 'model-loader-function']
    },
    {
      text: options.overlayText,
      collapsible: true,
      children: ['popup', 'callout']
    },
    {
      text: options.interactionText,
      collapsible: true,
      children: ['movable-element', 'picking']
    },
    {
      text: options.animationText,
      collapsible: true,
      children: ['animation', 'model-rotator']
    },
    {
      text: options.effectText,
      collapsible: true,
      children: [
        {
          text: options.natureText,
          collapsible: true,
          children: [
            'effects/rain',
            'effects/snow',
            'effects/water',
            'effects/water-pool',
            'effects/sandy-beach'
          ]
        },
        {
          text: options.skyAtmosphereText,
          collapsible: true,
          children: ['sky-box', 'sky-dome', 'effects/height-fog', 'effects/nebula-galaxy']
        },
        {
          text: options.lightText,
          collapsible: true,
          children: [
            'effects/bloom',
            'effects/sweep-light',
            'effects/light-gradient',
            'effects/light-pillar',
            'effects/radar-sweep',
            'effects/signal-wave',
            'effects/force-shield',
            'effects/scan-reveal',
            'meshes/wave-circle-mesh',
            'meshes/flow-line-mesh'
          ]
        },
        {
          text: options.particlesText,
          collapsible: true,
          children: ['effects/fireworks', 'effects/text-fireworks', 'effects/glow-sprite']
        }
      ]
    },
    {
      text: options.gisText,
      collapsible: true,
      children: ['gis/geo-reference', 'gis/geo-object', 'gis/geojson-layer', 'gis/tile-layer']
    }
  ]
}
