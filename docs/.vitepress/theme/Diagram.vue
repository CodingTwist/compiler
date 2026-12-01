<!-- Inlines a PlantUML SVG from guide/internals/diagrams so diagram.css can recolour it to the site theme. Usage: <Diagram name="Backend_Walk" /> -->
<script setup lang="ts">
const svgs = import.meta.glob("../../guide/internals/diagrams/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const props = defineProps<{ name: string }>();
const svg = svgs[`../../guide/internals/diagrams/${props.name}.svg`];
if (!svg) throw new Error(`Diagram not found: ${props.name}`);
</script>

<template>
  <div class="diagram" v-html="svg" />
</template>
