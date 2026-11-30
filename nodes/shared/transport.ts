import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
} from 'n8n-workflow';

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export async function flowFormRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('flowFormApi');
	const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}/api/v1${path}`,
		json: true,
		headers: { Accept: 'application/json' },
	};
	if (body) options.body = body;
	if (qs) options.qs = qs;

	return (await this.helpers.httpRequestWithAuthentication.call(
		this,
		'flowFormApi',
		options,
	)) as IDataObject;
}

export async function getFormOptions(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const options: INodePropertyOptions[] = [];
	let page = 1;
	let lastPage = 1;

	do {
		const response = await flowFormRequest.call(this, 'GET', '/forms', undefined, {
			per_page: 100,
			page,
		});
		for (const form of (response.data as IDataObject[]) ?? []) {
			options.push({ name: `${form.name} (${form.slug})`, value: form.uuid as string });
		}
		lastPage = Number((response.meta as IDataObject | undefined)?.last_page ?? 1);
		page++;
	} while (page <= lastPage);

	return options.sort((a, b) => a.name.localeCompare(b.name));
}
