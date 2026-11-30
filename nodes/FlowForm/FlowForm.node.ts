import {
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
} from 'n8n-workflow';

import { flowFormRequest, getFormOptions } from '../shared/transport';

// Programmatic style: "Get Many" follows FlowForm's opaque cursor (meta.next_cursor)
// across requests until the limit is reached, which declarative routing can't express cleanly.
export class FlowForm implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'FlowForm',
		name: 'flowForm',
		icon: { light: 'file:flowform.svg', dark: 'file:flowform.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Read submissions and form schemas from FlowForm',
		defaults: {
			name: 'FlowForm',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'flowFormApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Submission', value: 'submission' },
					{ name: 'Form', value: 'form' },
				],
				default: 'submission',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['submission'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'Get many submissions of a form, newest first',
						action: 'Get many submissions',
					},
				],
				default: 'getAll',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['form'] } },
				options: [
					{
						name: 'Get Schema',
						value: 'getSchema',
						description: 'Get a form with its steps, fields, options and conditions',
						action: 'Get a form schema',
					},
				],
				default: 'getSchema',
			},
			{
				displayName: 'Form Name or ID',
				name: 'formId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getForms' },
				required: true,
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				displayOptions: { show: { resource: ['submission'], operation: ['getAll'] } },
				default: false,
				description: 'Whether to return all results or only up to a given limit',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				displayOptions: {
					show: { resource: ['submission'], operation: ['getAll'], returnAll: [false] },
				},
				typeOptions: { minValue: 1 },
				default: 50,
				description: 'Max number of results to return',
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['submission'], operation: ['getAll'] } },
				options: [
					{
						displayName: 'Created After',
						name: 'since',
						type: 'dateTime',
						default: '',
						description: 'Only submissions created after this time',
					},
					{
						displayName: 'Status',
						name: 'status',
						type: 'options',
						options: [
							{ name: 'Abandoned', value: 'abandoned' },
							{ name: 'Completed', value: 'completed' },
							{ name: 'Draft', value: 'draft' },
						],
						default: 'completed',
					},
					{
						displayName: 'Include Metadata',
						name: 'includeMeta',
						type: 'boolean',
						default: false,
						description: 'Whether to include sensitive metadata such as the IP address',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getForms(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return getFormOptions.call(this);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const formId = encodeURIComponent(this.getNodeParameter('formId', i) as string);

				if (resource === 'form' && operation === 'getSchema') {
					const response = await flowFormRequest.call(this, 'GET', `/forms/${formId}/schema`);
					returnData.push({ json: (response.data as IDataObject) ?? response, pairedItem: { item: i } });
					continue;
				}

				if (resource === 'submission' && operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const limit = returnAll ? Infinity : (this.getNodeParameter('limit', i) as number);
					const filters = this.getNodeParameter('filters', i) as IDataObject;

					const qs: IDataObject = { per_page: Math.min(100, Number.isFinite(limit) ? limit : 100) };
					if (filters.since) qs.since = new Date(filters.since as string).toISOString();
					if (filters.status) qs.status = filters.status;
					if (filters.includeMeta) qs.include = 'meta';

					const results: IDataObject[] = [];
					let cursor: string | null | undefined;
					do {
						if (cursor) qs.cursor = cursor;
						const response = await flowFormRequest.call(
							this,
							'GET',
							`/forms/${formId}/submissions`,
							undefined,
							qs,
						);
						results.push(...((response.data as IDataObject[]) ?? []));
						cursor = (response.meta as IDataObject | undefined)?.next_cursor as string | null;
					} while (cursor && results.length < limit);

					for (const submission of results.slice(0, Number.isFinite(limit) ? limit : undefined)) {
						returnData.push({ json: submission, pairedItem: { item: i } });
					}
					continue;
				}

				throw new NodeOperationError(this.getNode(), `Unsupported operation "${operation}"`, {
					itemIndex: i,
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
