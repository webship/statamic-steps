<?php

/**
 * The site script of the pack's test site: what the build needs that the CMS's own commands do not do without asking
 * for a password on the command line. It runs in the web container, inside the app (php webship/statamic-site.php
 * <command>), and reads its answers as JSON on stdin, so a password never shows on a command line or in a log.
 *
 *   user        the super user of the suite: {"email": "...", "name": "...", "password": "..."} (made, or its name and
 *               password put back)
 *   delete-user an account: {"email": "..."}
 *   replicator  the field "Sections" (a replicator with the sets "Text block" and "Call to action") in the blog
 *               blueprint
 *   sample      the blog entry "Field notes", whose "Sections" hold one set of each kind
 *   counts      what the site holds, as JSON (a run of the suite must leave it as it found it)
 *
 * It works only through the CMS's own PHP API (its facades), as an addon does.
 */

use Statamic\Facades\Asset;
use Statamic\Facades\Blueprint;
use Statamic\Facades\Entry;
use Statamic\Facades\GlobalSet;
use Statamic\Facades\Nav;
use Statamic\Facades\Term;
use Statamic\Facades\User;

$root = dirname(__DIR__);
require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$command = $argv[1] ?? '';
$input = in_array($command, ['user', 'delete-user'], true) ? json_decode(stream_get_contents(STDIN) ?: '{}', true) : [];

switch ($command) {
    case 'user':
        foreach (['email', 'name', 'password'] as $key) {
            if (empty($input[$key])) {
                fwrite(STDERR, "user: no {$key} in the answers on stdin.\n");
                exit(1);
            }
        }
        $user = User::findByEmail($input['email']) ?: User::make()->email($input['email']);
        $user->password($input['password'])->makeSuper()->set('name', $input['name'])->save();
        echo "The super user {$input['email']} is ready.\n";
        break;

    case 'delete-user':
        $user = empty($input['email']) ? null : User::findByEmail($input['email']);
        if ($user) {
            $user->delete();
        }
        echo 'The account '.($input['email'] ?? '').($user ? ' is deleted' : ' was not there').".\n";
        break;

    case 'replicator':
        $blueprint = Blueprint::find('collections.blog.blog');
        if (! $blueprint) {
            fwrite(STDERR, "replicator: the blog blueprint is not there (is the starter kit installed?).\n");
            exit(1);
        }
        $text = fn ($handle, $display, $type = 'text') => ['handle' => $handle, 'field' => ['type' => $type, 'display' => $display]];
        $blueprint->ensureFieldInTab('sections', [
            'type' => 'replicator',
            'display' => 'Sections',
            'instructions' => 'Blocks of the entry, each a set: a text block or a call to action.',
            'collapse' => false,
            'listable' => 'hidden',
            'sets' => [
                'blocks' => [
                    'display' => 'Blocks',
                    'sets' => [
                        'text_block' => ['display' => 'Text block', 'fields' => [$text('heading', 'Heading'), $text('body', 'Body', 'textarea')]],
                        'call_to_action' => ['display' => 'Call to action', 'fields' => [$text('label', 'Label'), $text('link', 'Link')]],
                    ],
                ],
            ],
        ], 'main')->save();
        echo "The blog blueprint has the field Sections.\n";
        break;

    case 'sample':
        $entry = Entry::query()->where('collection', 'blog')->where('slug', 'field-notes')->first()
            ?: Entry::make()->collection('blog')->blueprint('blog')->slug('field-notes');
        $entry->date('2026-01-15')->published(true)->data([
            'title' => 'Field notes',
            'intro' => '<p>Notes from a walk along the creek, written down in blocks.</p>',
            'topics' => ['everyday'],
            'sections' => [
                ['id' => 'webshiptext1', 'type' => 'text_block', 'enabled' => true, 'heading' => 'What the water said', 'body' => 'It kept moving, and so did we.'],
                ['id' => 'webshipcta01', 'type' => 'call_to_action', 'enabled' => true, 'label' => 'Read the archive', 'link' => '/archive'],
            ],
        ])->save();
        echo "The blog entry Field notes is ready.\n";
        break;

    case 'counts':
        $titles = fn ($items) => $items->map(fn ($i) => (string) $i)->sort()->values()->all();
        $counts = [];
        foreach (Entry::all()->groupBy(fn ($e) => $e->collectionHandle()) as $handle => $entries) {
            $counts['entries.'.$handle] = $entries->count();
            $counts['entries.'.$handle.'.titles'] = md5(implode('|', $titles($entries->map(fn ($e) => $e->get('title').':'.($e->published() ? 'published' : 'draft')))));
        }
        foreach (Term::all()->groupBy(fn ($t) => $t->taxonomyHandle()) as $handle => $terms) {
            $counts['terms.'.$handle] = $terms->count();
        }
        $counts['assets'] = Asset::all()->count();
        $counts['assets.paths'] = md5(implode('|', $titles(Asset::all()->map(fn ($a) => $a->path()))));
        foreach (Nav::all() as $nav) {
            $tree = $nav->in('default');
            $counts['navigation.'.$nav->handle()] = $tree ? count($tree->tree()) : 0;
        }
        // A global's values as a person reads them: the Control Panel's save writes empty fields and the row ids of a
        // list field its own way, so those are left out, and the keys sorted.
        $canonical = function ($value) use (&$canonical) {
            if (! is_array($value)) {
                return $value;
            }
            $out = [];
            foreach ($value as $key => $item) {
                if ($key === 'id' || $item === null || $item === '' || $item === []) {
                    continue;
                }
                $out[$key] = $canonical($item);
            }
            if (! array_is_list($value)) {
                ksort($out);
            } else {
                $out = array_values($out);
            }

            return $out;
        };
        foreach (GlobalSet::all() as $set) {
            $values = $set->in('default');
            $counts['globals.'.$set->handle()] = md5(json_encode($canonical($values ? $values->data()->all() : [])));
        }
        $counts['users'] = User::all()->count();
        ksort($counts);
        echo json_encode($counts)."\n";
        break;

    default:
        fwrite(STDERR, "Usage: php statamic-site.php user|delete-user|replicator|sample|counts\n");
        exit(1);
}
