import type { Answer } from "./spec";

export interface DemoExample {
  id: string;
  input: string;
  /** Sample answers, keyed by question id, so the demo can show the prompt after clarifying. */
  answers: Readonly<Record<string, Answer>>;
}

const a = (text: string): Answer => ({ kind: "answer", text });

/** The answers are invented samples: the UI labels them as such before applying them. */
export const EXAMPLES: readonly DemoExample[] = [
  {
    id: "login", input: "Arregla esta cuestión que falla cuando inicio sesión.",
    answers: {
      "this-thing": a("El formulario de la pantalla /login."),
      symptom: a("Aparece \"401 Unauthorized\" aunque la contraseña es correcta."),
      reproduce: a("Siempre, con cuentas creadas desde la última versión."),
      expected: a("Una cuenta nueva entra y llega al panel principal."),
      stack: a("React con una API en Node.js"),
    },
  },
  {
    id: "houses", input: "Necesito algo para vender casas con inteligencia artificial.",
    answers: {
      something: a("Un asistente web que atiende a los interesados."),
      seller: a("Una inmobiliaria pequeña de Valparaíso."),
      "ai-role": a("Responder preguntas sobre cada propiedad y agendar visitas."),
      customer: a("Personas que buscan su primera vivienda."),
      budget: a("Un primer piloto en seis semanas."),
      acceptance: a("Un interesado agenda una visita sin ayuda de una persona."),
    },
  },
  {
    id: "parallel", input: "Haz que los agentes trabajen en paralelo sin romper nada.",
    answers: {
      "agent-tasks": a("Tres tareas independientes: endpoint de la API, formulario y pruebas E2E."),
      "break-nothing": a("El flujo de pago; lo comprueban las pruebas E2E y el build."),
      "agent-tool": a("Claude Code con git worktrees"),
      integration: a("Una persona revisa cada diff antes de integrarlo a main."),
      acceptance: a("Las tres ramas se integran y las pruebas E2E pasan."),
    },
  },
  {
    id: "earlier", input: "Agrega eso que conversamos anteriormente a mi proyecto.",
    answers: {
      "past-conversation": a("Un botón para exportar los reportes en CSV."),
      users: a("El equipo de finanzas, para revisar el cierre mensual."),
      stack: a("React y TypeScript"),
      acceptance: a("El CSV descargado tiene las mismas filas que la tabla en pantalla."),
    },
  },
  {
    id: "hire", input: "Quiero construir una aplicación donde agentes de IA puedan contratar personas para realizar tareas físicas.",
    answers: {
      "tasks-region": a("Compras y entregas pequeñas en Santiago de Chile."),
      authority: a("Una persona aprueba cada contratación, con un límite de 20 dólares por tarea."),
      proof: a("Cada tarea se cierra con una foto y la confirmación del solicitante."),
      stack: a("Proyecto nuevo, sin tecnología elegida"),
      acceptance: a("Un agente publica una tarea, una persona la acepta y queda registrada."),
    },
  },
  {
    id: "performance", input: "Mejora el rendimiento de mi aplicación sin cambiar su comportamiento actual.",
    answers: {
      metric: a("La lista de productos tarda 4 segundos en cargar."),
      target: a("La lista carga en menos de 1 segundo con los mismos datos."),
      stack: a("Next.js con PostgreSQL"),
      acceptance: a("Todas las pruebas existentes siguen pasando."),
      users: a("Clientes de la tienda, casi siempre desde el teléfono."),
    },
  },
];
