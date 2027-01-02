import type {
  SidebarItemCategoryConfig,
  SidebarItemConfig
} from '@docusaurus/plugin-content-docs/src/sidebars/types.js';
const sidebars: { docsSidebar: Array<SidebarItemCategoryConfig | SidebarItemConfig> } = {
  docsSidebar: [
    {
      type: 'category',
      label: 'Start here',
      collapsible: false,
      items: [
        'introduction/overview',
        'introduction/firstTest',
        'exampleCells',
        'introduction/why',
        'introduction/comparison'
      ]
    },
    {
      type: 'category',
      label: 'User Stories',
      collapsible: false,
      items: ['userStories/oneFeatureManyTeams', 'userStories/existingTests', 'userStories/agents']
    },
    {
      type: 'category',
      label: 'Guides',
      collapsible: false,
      items: [
        { type: 'doc', id: 'generateTests', label: 'Generate tests' },
        { type: 'doc', id: 'generateReports', label: 'Report the results' },
        { type: 'doc', id: 'generateGherkins', label: 'Generate features' },
        { type: 'doc', id: 'generateComments', label: 'Add step comments' },
        'pathRules',
        { type: 'doc', id: 'testOracle', label: 'Manage Examples with Test Oracle' }
      ]
    },

    {
      type: 'category',
      label: 'Try it in the browser',
      collapsible: false,
      items: [
        {
          type: 'category',
          label: 'Test Generation',
          collapsible: false,
          items: ['demos/fullImplement', 'demos/generateTests', 'demos/generateComments']
        },
        {
          type: 'category',
          label: 'Test Oracle',
          collapsible: false,
          items: ['demos/oracleNumber', 'demos/oracleIntl']
        }
      ]
    },

    {
      type: 'category',
      label: 'Reference',
      collapsible: false,
      items: [
        'commands',
        'api',
        'updating',
        {
          type: 'link',
          label: 'API References',
          href: '/references/lib/transpiler.api'
        }
      ]
    }
  ]
};

export default sidebars;
