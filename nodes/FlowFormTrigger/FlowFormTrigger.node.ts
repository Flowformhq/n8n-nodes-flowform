import type {
	IDataObject,
	IHookFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { verifyFlowFormSignature } from '../shared/signature';
import { flowFormRequest, getFormOptions } from '../shared/transport';

const ALL_FORMS = '__all__';

export class FlowFormTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'FlowForm Trigger',
		name: 'flowFormTrigger',
		icon: { light: 'file:flowform.svg', dark: 'file:flowform.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when FlowForm receives a new submission',
		defaults: {
			name: 'FlowForm Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'flowFormApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'New Submission',
						value: 'submission.created',
						description: 'A form receives a new submission',
					},
				],
				default: 'submission.created',
			},
			{
				displayName: 'Form Name or ID',
				name: 'formId',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getFormsWithAll',
				},
				default: ALL_FORMS,
				description:
					'Form to watch, or all forms you own. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	};

	methods = {
		loadOptions: {
			async getFormsWithAll(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return [{ name: 'All Forms', value: ALL_FORMS }, ...(await getFormOptions.call(this))];
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (!staticData.subscriptionId) return false;

				const webhookUrl = this.getNodeWebhookUrl('default');
				let page = 1;
				let lastPage = 1;
				do {
					const response = await flowFormRequest.call(this, 'GET', '/webhooks', undefined, { page });
					for (const sub of (response.data as IDataObject[]) ?? []) {
						if (sub.uuid === staticData.subscriptionId) {
							if (sub.target_url === webhookUrl && sub.is_active) return true;
							return false;
						}
					}
					lastPage = Number((response.meta as IDataObject | undefined)?.last_page ?? 1);
					page++;
				} while (page <= lastPage);

				delete staticData.subscriptionId;
				delete staticData.secret;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				const event = this.getNodeParameter('event') as string;
				const formId = this.getNodeParameter('formId') as string;

				const body: IDataObject = {
					target_url: webhookUrl,
					events: [event],
					source: 'n8n',
				};
				if (formId && formId !== ALL_FORMS) body.form_uuid = formId;

				const response = await flowFormRequest.call(this, 'POST', '/webhooks', body);
				const subscription = response.data as IDataObject | undefined;
				if (!subscription?.uuid || !subscription?.secret) {
					throw new NodeOperationError(
						this.getNode(),
						'FlowForm did not return a subscription ID and signing secret',
					);
				}

				const staticData = this.getWorkflowStaticData('node');
				staticData.subscriptionId = subscription.uuid;
				staticData.secret = subscription.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.subscriptionId) {
					try {
						await flowFormRequest.call(this, 'DELETE', `/webhooks/${staticData.subscriptionId}`);
					} catch (error) {
						const status = (error as { httpCode?: string }).httpCode;
						if (status !== '404') return false;
					}
				}
				delete staticData.subscriptionId;
				delete staticData.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const staticData = this.getWorkflowStaticData('node');
		const secret = (staticData.secret as string | undefined) ?? '';
		const header = this.getHeaderData()['x-flowform-signature-256'] as string | undefined;

		// Re-serialising req.body can't reproduce PHP's json_encode bytes, so only the raw body is verifiable.
		if (!req.rawBody || !verifyFlowFormSignature(header, req.rawBody, secret)) {
			const res = this.getResponseObject();
			res.status(401).json({ message: 'Invalid FlowForm signature' });
			return { noWebhookResponse: true };
		}

		return {
			workflowData: [this.helpers.returnJsonArray(this.getBodyData() as IDataObject)],
		};
	}
}
