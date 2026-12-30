import { Asset, assetManager, AssetManager, resources } from 'cc';

type AssetType<T extends Asset> = new (...args: any[]) => T;

export interface ResourceFolder {
    readonly path: string;
    readonly bundle?: string;
}

export class ResourceManager {
    static readonly instance = new ResourceManager();
    private readonly bundleLoads = new Map<string, Promise<AssetManager.Bundle>>();
    private constructor() {}

    loadAsset<T extends Asset>(path: string, type: AssetType<T>): Promise<T> {
        return this.readAsset(resources, path, type);
    }

    async loadBundleAsset<T extends Asset>(bundle: string, path: string, type: AssetType<T>): Promise<T> {
        return this.readAsset(await this.getBundle(bundle), path, type);
    }

    async loadFolder<T extends Asset>(folder: ResourceFolder, type: AssetType<T>): Promise<T[]> {
        const bundle = folder.bundle ? await this.getBundle(folder.bundle) : resources;
        return new Promise<T[]>((resolve, reject) => {
            bundle.loadDir(folder.path, type, (error, assets) => {
                if (error) reject(new Error(`[${bundle.name}/${folder.path}] ${error.message}`));
                else resolve(assets);
            });
        });
    }

    loadFolders<T extends Asset>(folders: readonly ResourceFolder[], type: AssetType<T>): Promise<T[][]> {
        return Promise.all(folders.map(folder => this.loadFolder(folder, type)));
    }

    getBundle(name: string): Promise<AssetManager.Bundle> {
        const loaded = assetManager.getBundle(name);
        if (loaded) return Promise.resolve(loaded);
        const loading = this.bundleLoads.get(name);
        if (loading) return loading;
        const request = new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, (error, bundle) => {
                if (error) reject(new Error(`[Bundle ${name}] ${error.message}`));
                else resolve(bundle);
            });
        }).then(bundle => {
            this.bundleLoads.delete(name);
            return bundle;
        }, error => {
            this.bundleLoads.delete(name);
            throw error;
        });
        this.bundleLoads.set(name, request);
        return request;
    }

    private readAsset<T extends Asset>(bundle: AssetManager.Bundle, path: string, type: AssetType<T>) {
        return new Promise<T>((resolve, reject) => {
            bundle.load(path, type, (error, asset) => {
                if (error) reject(new Error(`[${bundle.name}/${path}] ${error.message}`));
                else resolve(asset);
            });
        });
    }
}
