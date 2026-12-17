import type { InteractiveTourDefinition } from '../types/assistant';
import type { AppSection } from '../types/school';

/**
 * Interactive tours ("Aprender a usar esta sección") mapped to real, stable
 * [data-tour="..."] DOM selectors across the platform.
 * Every step includes a fallbackExplanation so tours never break if a control
 * is collapsed on mobile or unavailable for a given role.
 */
export const INTERACTIVE_TOURS: Record<AppSection, InteractiveTourDefinition> = {
  dashboard: {
    id: 'tour_dashboard',
    section: 'dashboard',
    tutorialId: 'tut_ingresar_plataforma',
    title: 'Recorrido del Panel principal',
    description: 'Conocé cómo orientarte en la plataforma, cambiar el año lectivo y acceder a cada módulo.',
    steps: [
      {
        id: 'dash_sidebar',
        selector: '[data-tour="sidebar-nav"]',
        title: 'Menú principal de módulos',
        description:
          'Desde este panel lateral accedés a los módulos habilitados según tu rol y permisos (Inscripciones, Alumnos, Fichas PDF, Exportaciones y Administración).',
        tip: 'En celulares y tablets podés abrir este menú desde el botón superior izquierdo.',
        fallbackExplanation:
          'El menú principal se encuentra a la izquierda en pantallas amplias o en el botón de menú (tres líneas) en la esquina superior izquierda en dispositivos móviles.',
        placement: 'right',
      },
      {
        id: 'dash_year',
        selector: '[data-tour="year-selector"]',
        title: 'Selector de ciclo lectivo',
        description:
          'Permite cambiar rápidamente el año calendario que estás consultando (2027, 2028, 2029...). Todas las estadísticas e inscripciones se filtran según este año.',
        tip: 'Los datos de años anteriores nunca se sobrescriben al cambiar de ciclo.',
        fallbackExplanation:
          'El selector de «Ciclo lectivo» está ubicado en la barra superior y determina qué año calendario estás consultando.',
        placement: 'bottom',
      },
      {
        id: 'dash_new_enrollment',
        selector: '[data-tour="new-enrollment-btn"]',
        title: 'Acceso rápido a Nueva inscripción',
        description:
          'Si tu rol tiene permiso de carga, este botón abre en cualquier pantalla el formulario para inscribir un alumno nuevo o reinscribir uno existente.',
        fallbackExplanation:
          'El botón «Nueva inscripción» aparece en la esquina superior derecha para los usuarios con permiso de creación de inscripciones.',
        placement: 'bottom',
      },
      {
        id: 'dash_help_controls',
        selector: '[data-tour="contextual-help-btn"]',
        title: 'Ayuda contextual y recorridos',
        description:
          'En cualquier pantalla podés pulsar este botón para que el asistente te explique qué campos completar, qué acciones existen y qué permisos requiere la sección actual.',
        fallbackExplanation:
          'El botón de «Ayuda de esta pantalla» está siempre disponible en la barra superior junto al selector de tema claro/oscuro.',
        placement: 'bottom',
      },
      {
        id: 'dash_main_content',
        selector: '[data-tour="main-workspace"]',
        title: 'Resumen del ciclo lectivo',
        description:
          'En esta área visualizás el total de inscripciones del año, alumnos históricos, ocupación por curso/división y accesos rápidos a las tareas más frecuentes.',
        fallbackExplanation:
          'El panel central concentra los indicadores de matrícula del ciclo activo y accesos directos a los módulos.',
        placement: 'top',
      },
    ],
  },

  enrollments: {
    id: 'tour_enrollments',
    section: 'enrollments',
    tutorialId: 'tut_registrar_alumno',
    title: 'Recorrido del módulo Inscripciones',
    description: 'Aprendé paso a paso cómo buscar, filtrar, registrar y gestionar inscripciones.',
    steps: [
      {
        id: 'enr_new_btn',
        selector: '[data-tour="new-enrollment-btn"]',
        title: '1. Botón «Nueva inscripción»',
        description:
          'Este botón inicia tanto el registro de un alumno nuevo como la reinscripción de un estudiante existente. Al abrirlo podrás cargar datos personales, curso/división, documentación y datos familiares.',
        tip: 'Durante este recorrido no se abrirá ni guardará ningún formulario automáticamente.',
        fallbackExplanation:
          'El botón «Nueva inscripción» está en la parte superior derecha (visible si tu cuenta cuenta con permiso para crear inscripciones).',
        placement: 'bottom',
      },
      {
        id: 'enr_year',
        selector: '[data-tour="year-selector"]',
        title: '2. Seleccionar el año de inscripción',
        description:
          'Antes de cargar o buscar registros, confirmá aquí el año calendario activo. Cada ciclo mantiene sus inscripciones de forma independiente.',
        fallbackExplanation:
          'En la barra superior encontrás el selector de «Ciclo lectivo» para cambiar entre años pasados, actuales y futuros.',
        placement: 'bottom',
      },
      {
        id: 'enr_filters',
        selector: '[data-tour="enrollments-filters"]',
        title: '3. Buscador y filtros por curso y división',
        description:
          'Filtrá rápidamente el listado por apellido, nombre, DNI, legajo, curso/sala/grado, división, orientación o estado (Confirmada, Pendiente, Baja).',
        fallbackExplanation:
          'En la parte superior de Inscripciones tenés el buscador y los desplegables para filtrar por curso, división, orientación y estado.',
        placement: 'bottom',
      },
      {
        id: 'enr_actions',
        selector: '[data-tour="enrollments-actions"]',
        title: '4. Exportación filtrada y lote de fichas PDF',
        description:
          'Desde estos controles podés exportar a Excel exactamente el listado filtrado o descargar un paquete ZIP con las fichas PDF A4 de los alumnos visibles.',
        fallbackExplanation:
          'Sobre el encabezado de Inscripciones se ubican las acciones para exportar el listado filtrado a Excel o generar fichas PDF en lote.',
        placement: 'bottom',
      },
      {
        id: 'enr_table',
        selector: '[data-tour="enrollments-table"]',
        title: '5. Listado de registros y trazabilidad',
        description:
          'Aquí consultás cada inscripción creada con su número correlativo, curso/división, documentación presentada, usuario responsable y botones para ver historial, editar o generar la ficha PDF individual.',
        fallbackExplanation:
          'En la tabla central aparecen todas las inscripciones del año seleccionado con sus botones de Editar, Ver historial y Generar ficha PDF.',
        placement: 'top',
      },
    ],
  },

  students: {
    id: 'tour_students',
    section: 'students',
    tutorialId: 'tut_consultar_historiales',
    title: 'Recorrido de Alumnos e historial',
    description: 'Consultá legajos permanentes, historiales multianuales y lanzá reinscripciones.',
    steps: [
      {
        id: 'stu_search',
        selector: '[data-tour="students-search"]',
        title: 'Buscador de legajos permanentes',
        description:
          'Buscá cualquier estudiante de la institución por apellido, nombre, DNI o código de legajo permanente.',
        fallbackExplanation:
          'El buscador de alumnos se ubica en la parte superior del panel izquierdo de la sección Alumnos e historial.',
        placement: 'bottom',
      },
      {
        id: 'stu_detail',
        selector: '[data-tour="students-detail"]',
        title: 'Ficha vigente e historial multianual',
        description:
          'Al seleccionar un alumno verás sus datos vigentes (editables sin alterar años pasados) y su historial completo año por año, con accesos para reinscribir o generar su ficha PDF.',
        fallbackExplanation:
          'El panel derecho muestra la ficha integral del alumno seleccionado, su botón «Reinscribir» y el historial de cada ciclo cursado.',
        placement: 'left',
      },
    ],
  },

  pdf: {
    id: 'tour_pdf',
    section: 'pdf',
    tutorialId: 'tut_generar_ficha_pdf',
    title: 'Recorrido de Fichas PDF',
    description: 'Generá fichas institucionales A4 de dos páginas individuales o en archivo ZIP.',
    steps: [
      {
        id: 'pdf_year',
        selector: '[data-tour="year-selector"]',
        title: 'Año de las fichas a generar',
        description:
          'Confirmá el ciclo lectivo correspondiente. También podés cambiar el año dentro de los filtros del propio módulo Fichas PDF.',
        fallbackExplanation:
          'Podés elegir el ciclo lectivo tanto en la barra superior como en el filtro de año de Fichas PDF.',
        placement: 'bottom',
      },
      {
        id: 'pdf_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Filtros, vista previa individual y descarga ZIP',
        description:
          'Filtrá por curso o división, revisá cada ficha A4 de 2 páginas con el botón individual o descargá un paquete ZIP con todas las fichas seleccionadas.',
        tip: 'Los nombres de archivos omiten DNI y CUIL por seguridad y privacidad.',
        fallbackExplanation:
          'Desde la pantalla principal de Fichas PDF podés previsualizar fichas individuales A4 o descargar paquetes ZIP por curso y división.',
        placement: 'top',
      },
    ],
  },

  comparison: {
    id: 'tour_comparison',
    section: 'comparison',
    tutorialId: 'tut_consultar_informes',
    title: 'Recorrido de Comparativa anual',
    description: 'Contrastá la evolución de matrícula y documentación entre distintos ciclos lectivos.',
    steps: [
      {
        id: 'comp_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Selección de años y gráficos interanuales',
        description:
          'Activá o desactivá los ciclos lectivos que querés comparar, analizá la evolución de matrícula por curso y descargá el reporte comparativo a Excel si contás con permiso.',
        fallbackExplanation:
          'En Comparativa anual elegís qué años contrastar para visualizar gráficos evolutivos y tablas de variación.',
        placement: 'top',
      },
    ],
  },

  export: {
    id: 'tour_export',
    section: 'export',
    tutorialId: 'tut_exportar_excel',
    title: 'Recorrido de Exportar a Excel',
    description: 'Exportá nóminas multianuales con datos institucionales y hoja de trazabilidad.',
    steps: [
      {
        id: 'exp_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Modos de exportación multianual',
        description:
          'Elegí el alcance (Todos los años, Un año, Varios años, Curso, División o Historial de un alumno), revisá la cantidad de registros y descargá el archivo .xlsx con hoja TRAZABILIDAD.',
        fallbackExplanation:
          'En Exportar a Excel seleccionás el alcance deseado, aplicás los filtros correspondientes y descargás el archivo .xlsx.',
        placement: 'top',
      },
    ],
  },

  settings: {
    id: 'tour_settings',
    section: 'settings',
    tutorialId: 'tut_configurar_anio',
    title: 'Recorrido de Ciclos y oferta',
    description: 'Administrá años calendario y configurá cursos, salas, grados, divisiones y cupos.',
    steps: [
      {
        id: 'set_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Pestañas de Ciclos lectivos y Oferta académica',
        description:
          'Desde «Ciclos lectivos» agregás años futuros o anteriores y definís el año predeterminado. Desde «Oferta académica» configurás cada curso/división, turno y cupo, o copiás la oferta de otro año.',
        fallbackExplanation:
          'En Ciclos y oferta alternás entre la pestaña de Ciclos lectivos y la pestaña de Oferta académica.',
        placement: 'top',
      },
    ],
  },

  institutions: {
    id: 'tour_institutions',
    section: 'institutions',
    tutorialId: 'tut_configurar_institucion',
    title: 'Recorrido de Instituciones',
    description: 'Configurá datos oficiales, CUE, escudo institucional y plantillas por nivel.',
    steps: [
      {
        id: 'inst_selector',
        selector: '[data-tour="institution-selector"]',
        title: 'Selector multiinstitucional',
        description:
          'Cuando sos Administrador General y hay más de un establecimiento, podés cambiar aquí la institución activa en cualquier momento.',
        fallbackExplanation:
          'El selector de institución en la barra superior aparece para el Administrador General cuando existen dos o más instituciones registradas.',
        placement: 'bottom',
      },
      {
        id: 'inst_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Identidad, escudo y plantilla del nivel',
        description:
          'Editá los datos oficiales del establecimiento, subí el escudo en PNG/JPG/SVG y personalizá los bloques visibles de la ficha según el nivel educativo.',
        fallbackExplanation:
          'En el panel de Instituciones podés actualizar datos oficiales, autoridades, escudo y plantilla por nivel.',
        placement: 'top',
      },
    ],
  },

  users: {
    id: 'tour_users',
    section: 'users',
    tutorialId: 'tut_crear_usuarios_permisos',
    title: 'Recorrido de Usuarios y roles',
    description: 'Autorizá nuevas cuentas y administrá roles y permisos granulares.',
    steps: [
      {
        id: 'usr_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Autorización de cuentas y matriz de permisos',
        description:
          'Registrá correos de Google autorizados asignándoles rol (Administrador Institucional, Personal Administrativo o Consulta) y ajustá sus permisos específicos. También podés desactivar usuarios sin perder su auditoría.',
        fallbackExplanation:
          'Desde Usuarios y roles gestionás invitaciones por correo de Google y los permisos de cada usuario activo.',
        placement: 'top',
      },
    ],
  },

  audit: {
    id: 'tour_audit',
    section: 'audit',
    tutorialId: 'tut_revisar_trazabilidad',
    title: 'Recorrido de Auditoría y trazabilidad',
    description: 'Controlá quién creó, modificó o exportó registros en el establecimiento.',
    steps: [
      {
        id: 'aud_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Historial inmutable de acciones',
        description:
          'Filtrá por tipo de acción, usuario responsable o texto libre para revisar altas, modificaciones, cambios de curso, bajas, PDF generados y exportaciones Excel.',
        fallbackExplanation:
          'El módulo Auditoría muestra cronológicamente cada operación registrada sin posibilidad de edición ni borrado.',
        placement: 'top',
      },
    ],
  },

  help: {
    id: 'tour_help',
    section: 'help',
    tutorialId: 'tut_ingresar_plataforma',
    title: 'Recorrido del Centro de ayuda',
    description: 'Aprendé a buscar tutoriales, seguir tu progreso y administrar la base de conocimientos.',
    steps: [
      {
        id: 'help_workspace',
        selector: '[data-tour="main-workspace"]',
        title: 'Tutoriales, guías rápidas y progreso',
        description:
          'Usá el buscador y los filtros por módulo o estado (Pendientes / Completados) para capacitarte a tu ritmo. Los administradores también pueden gestionar artículos y configurar el Asistente Virtual.',
        fallbackExplanation:
          'El Centro de ayuda organiza todos los tutoriales paso a paso, FAQs, soluciones frecuentes y tu progreso personal.',
        placement: 'top',
      },
    ],
  },
};
